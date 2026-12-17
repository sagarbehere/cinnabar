// Records a set of writes and what they changed, then applies them in one storage transaction.
// Undo and redo work out their writes from that record when they run (`undo-rows.ts`; [CMD-15],
// [CMD-16], ADR 080).
//
// Reads inside a step see the stored rows as the step began, not its own writes: an operation decides
// each value once, from what it read, and writes it once (R-126: a list's add and remove are one change).
// `write` enforces it: a second, different write to one column of one row in a step throws (ADR 157),
// unless the first was declared a re-plan (`replan`, used only by `rekeyTwins` in `ordering.ts`). Reads that lay
// `written()` over the stored rows plan from what the step wrote: siblings while a block moves
// (`siblingsOf`, ADR 081), and a task's options (`liveOptions`, `clearPropValue` in `task-options.ts`),
// so a second plan for them that differs from the first is a write the check sees.
// [DATA-58] Completions aren't written by the operation that asks for them: it records them (`complete`), and the
// context's one writer of completions writes them at the step's end, seeing the whole step (ADR 200 decision 26).
import type { NamedRow } from './one-line';
import { DATE_FIELDS, DATE_GROUPS, type Change, type IsoDate } from '@cinnabar/filter';
import { isSigned } from './tables';
import type { MutationOp, Row, SqlValue, StorageAdapter, TableName } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import type { CommitWith, DeepReadonly } from './commit-hook';
import { CoreError } from './errors';
import { canonicalJson, parsedJson } from './json';
import { CREATION_UNDONE, revivalOf } from './lifecycle';
import type { RepeatAnchor, SeriesMove } from './recurrence';

/**
 * [DATA-58] What the step's end did with a task whose completion the step recorded: done; done as a series without its
 * anchor's own date (`inert`, [DATA-53]) or on its last occurrence (`ended`, [DATA-54]); moved forward to `next`, with the
 * occurrences `skipped` ([DATA-17]), the `occurrence` completed and its done `copy`'s id ([DATA-57], ADR 204 decision 8: what
 * [CMD-61]'s hold asks); or, a subtask completed with a series that moved forward, reset with it and copied ([DATA-56]).
 */
export type Completion =
  | { id: string; outcome: 'done' | 'ended' | 'copied' }
  | { id: string; outcome: 'inert'; anchor: RepeatAnchor }
  | ({ id: string; outcome: 'advanced'; occurrence: IsoDate; copy: string } & SeriesMove);

/** [DROP-13] A drop's changes to a task it completes, for the task's done copy, in stored form (ADR 200 decision 27, D135). */
export interface CopyEdits {
  /** The copy's own columns the rules change: its date groups, whole, and its yes/no columns. */
  task: Row;
  tags: { add: readonly string[]; remove: readonly string[] };
  /** Each property the rules change: its value's JSON (null: none), or a multi-select's options. */
  props: readonly { propertyId: string; value: SqlValue; options: readonly string[] | null }[];
  /** A rule's move: the copy goes under this parent (null: the top level), last. */
  parent?: string | null;
}

/** [DATA-63] What a step's operations changed on one task, and the fields they asked for themselves (ADR 216's amendment). */
export interface Decided {
  changes: readonly Change[];
  asked: readonly string[];
}

/** [DROP-13] What a drop planned for a completion before writing: a plain one, or a done copy with its edits (D135). */
export type CompletionHint = { plain: true } | { copy: CopyEdits };

/**
 * What a step runs against (`CoreContext` extends it): storage, the device that signs, the clock, new ids, and the one
 * writer of completions, which `inTx` runs at the step's end. Required, so a context can't drop completions (E-08, D131).
 */
export interface StepContext {
  storage: StorageAdapter;
  /** Device label written to created_by / updated_by ([DATA-09]). */
  device: string;
  clock: Clock;
  /** New row and option ids. */
  ids: () => string;
  /** [DATA-58] Writes every completion `tx` recorded, once each, by `ctx`'s clock, and says what it did with each. */
  writeCompletions: (tx: Tx, ctx: StepContext) => Promise<readonly Completion[]>;
  /** [DATA-63] Writes what the decisions `tx` recorded call for, once each task, after the completions (ADR 216). */
  writeDecisions: (tx: Tx) => Promise<void>;
}

/** One row a command touched: whether it created it, what it left there, and what was there before. */
export interface RowChange {
  table: TableName;
  id: string;
  created: boolean;
  /** Each column the command wrote, as it left it. */
  after: Row;
  /** The row as it was before the command, every column (empty for a row it created). */
  original: Row;
}

/** [DATA-46] Each date group's columns, from the catalogue: a write names all of a group or none (ADR 200 decision 2). */
const GROUPS_OF_A_DATE = DATE_FIELDS.map((f) => [f, ...Object.values(DATE_GROUPS[f])]);

/**
 * Columns that move together (`docs/architecture.md` §4 rule 6): a task's lifecycle, its completion,
 * its place, a view's group and place, each date group, a series' rule and count, a copy's identity. A write that changes one writes the group as given; undo compares the group (ADR 084).
 */
export const COLUMN_GROUPS: readonly (readonly string[])[] = [
  ['isDeleted', 'deleted_at', 'purged_at', CREATION_UNDONE],
  ['status', 'completed_at'],
  ['parent_id', 'order_key'],
  ['sidebar_group_id', 'order_key'], // [DATA-66] a view moved to a group: the later device's group and place win together
  // [DATA-45] ADR 200 decision 52: each date group, a series' rule and count, and a done copy's identity
  ...GROUPS_OF_A_DATE,
  ['recurrence', 'repeat_done'],
  ['repeat_of', 'repeat_date', 'copy_of'],
];

/**
 * [DATA-46] R-376: a write that names part of a date group is refused, since it would leave the rest stale (a date without
 * the instant that fits it reads as no time). Every writer builds groups with `dateGroup`. Undo writes the values it recorded
 * (`revert`), whole groups by `COLUMN_GROUPS`; an import (`upsertKnown`) writes the columns its file's row holds, whole in
 * every file the app exports (a hand-made file with part of a group leaves the rest, read as `tasks_v` reads it).
 */
function refusePartialDateGroup(table: TableName, values: Row): void {
  if (table !== 'task') return;
  for (const group of GROUPS_OF_A_DATE) {
    const named = group.filter((c) => c in values);
    if (named.length && named.length < group.length)
      throw new Error(
        `A write named ${named.join(', ')} without the rest of its date group (${group.join(', ')}): build it with dateGroup (ADR 200).`,
      );
  }
}

/** Bookkeeping: who wrote last. Written only along with a change ([DATA-09]), never compared. */
export const BOOKKEEPING = 'updated_by';

/** JSON text in one form (`canonicalJson`), or null when it doesn't parse. */
function canonicalText(text: string): string | null {
  const parsed = parsedJson(text); // not JSON (another version's text, a damaged row): compared as text
  return parsed ? canonicalJson(parsed.value) : null;
}

/**
 * Two stored values of one column that are the same, a missing value being null: as stored, except a
 * JSON column, whose values are the same when they parse the same, whatever their key order or spacing
 * (ADR 126: no caller compares JSON itself).
 */
export function sameValue(
  at: { storage: Pick<StorageAdapter, 'isJson'>; table: TableName; column: string },
  a: SqlValue | undefined,
  b: SqlValue | undefined,
): boolean {
  if ((a ?? null) === (b ?? null)) return true;
  if (typeof a !== 'string' || typeof b !== 'string' || !at.storage.isJson(at.table, at.column)) return false;
  const [x, y] = [canonicalText(a), canonicalText(b)];
  return x !== null && x === y;
}

/** What one user action did. Replaying `forward` is idempotent (inserts are upserts). */
export interface ChangeSet {
  forward: MutationOp[];
  /** The rows touched, in the order first touched. */
  rows: RowChange[];
  /** [DATA-58] Each completion the step's end wrote, as recorded: a completion's toast reads it here (E-01). */
  completions: readonly Completion[];
}

/** A column as the step left a row: what it wrote, else what it found (`after` holds only what changed, and a write doesn't repeat a row's ids). */
export const leftAs = (r: RowChange, column: string) => (column in r.after ? r.after[column] : r.original[column]);

/** How a write may treat what this step already wrote (ADR 157). */
export interface WriteOptions {
  /**
   * A provisional write: a later write in the step may replace it. Only `rekeyTwins` (ADR 081 decision 3):
   * a twin it re-keys may be placed later by the same block move. It replaces no earlier, firm write.
   */
  replan?: boolean;
}

/** What an update of a row that isn't there says: an id from outside (Phase 8's agent) names nothing (Q66, ADR 084). */
const NO_SUCH_ROW = 'That doesn’t exist.';

export class Tx {
  private readonly forward: MutationOp[] = [];
  /** Original values of each touched row's columns, captured before the first write. */
  private readonly originals = new Map<string, { table: TableName; id: string; existed: boolean; values: Row }>();
  /** The rows `readAhead` was handed, whole and as stored before this step, by `table:id` (`storedAhead`). */
  private readonly ahead = new Map<string, Row>();
  /** Each written row's values so far, by table and id: what the rows will hold once this applies. */
  private readonly pending = new Map<TableName, Map<string, Row>>();
  /** The columns of each row (`table:id`) whose last write was a re-plan: a later write may replace it (ADR 157). */
  private readonly provisional = new Map<string, Set<string>>();

  /** [DATA-58] The tasks whose completion this step recorded, in order, each once. */
  private readonly toComplete = new Set<string>();
  /** [DROP-13] What a drop planned for a completion it recorded, by task. */
  private readonly hints = new Map<string, CompletionHint>();
  /** [DATA-63] What the step's operations changed on each task, and the fields they asked for, as the rule of decisions reads them, by task. */
  private readonly decisions = new Map<string, Decided>();

  /** The step's one time (`time`), read from the clock once. */
  private at: string | undefined;
  /** Set once the step's change set is built: a write after it would be in no commit, so it throws. */
  private sealed = false;

  constructor(private readonly ctx: StepContext) {}

  /**
   * [DATA-58] Records that the step completes task `id`, for the writer of completions at its end; its row must have been
   * read ahead (`liveRowsAheadTx`), which the writer reads it from. Recorded twice, it is completed once. A drop gives
   * what it planned for it (`hint`, [DROP-13]), which the writer holds to.
   */
  complete(id: string, hint?: CompletionHint): void {
    if (!this.ahead.has(`task:${id}`))
      throw new Error(`A completion of ${id} was recorded without its row read ahead (liveRowsAheadTx).`);
    this.toComplete.add(id);
    if (hint && !this.hints.has(id)) this.hints.set(id, hint);
  }

  /** [DROP-13] What a drop planned for task `id`'s completion; none when no drop planned it. */
  hintOf(id: string): CompletionHint | undefined {
    return this.hints.get(id);
  }

  /** [DATA-58] The tasks whose completion the step recorded, in the order first recorded: the writer of completions' list. */
  get completing(): readonly string[] {
    return [...this.toComplete];
  }

  /**
   * [DATA-63] Records what an operation of the step changed on task `id` (`changes`), and the fields it asked for itself
   * (`asked`: a view whose filter requires them), for the writer of decisions at the step's end (ADR 216). Recorded twice,
   * both add up.
   */
  decide(id: string, changes: readonly Change[], asked: readonly string[] = []): void {
    if (!changes.length && !asked.length) return;
    const was = this.decisions.get(id);
    this.decisions.set(id, {
      changes: [...(was?.changes ?? []), ...changes],
      asked: [...(was?.asked ?? []), ...asked],
    });
  }

  /** [DATA-63] What the step's operations recorded, by task, in the order first recorded: the writer of decisions' list. */
  get deciding(): ReadonlyMap<string, Decided> {
    return this.decisions;
  }

  /** R-317, B-85: the step's one time: every stamp it writes (a completion's `completed_at`) is the same, however many rows. */
  time(): string {
    return (this.at ??= this.ctx.clock.now());
  }

  /**
   * The rows of `table` this transaction has written so far, with the values written and whether it
   * created them: what a read planning the next write must lay over the stored rows (ADR 081).
   */
  written(table: TableName): ReadonlyMap<string, { values: Row; created: boolean }> {
    const out = new Map<string, { values: Row; created: boolean }>();
    for (const id of this.pending.get(table)?.keys() ?? []) out.set(id, this.writtenRow(table, id)!);
    return out;
  }

  /** `written`'s entry for one row, without copying the table's: a per-row read over a long step (B-98: 4 s at 10,000 tasks). */
  writtenRow(table: TableName, id: string): { values: Row; created: boolean } | undefined {
    const values = this.pending.get(table)?.get(id);
    return values && { values, created: this.originals.get(`${table}:${id}`)?.existed === false };
  }

  /**
   * Records a write; one that changes nothing is no write at all. A column this step already wrote may
   * be written again only with the same value, or over a declared re-plan (ADR 157): otherwise a
   * different value means two writers each decided it from their own read, and one of them would be lost.
   */
  private write(op: MutationOp, o: WriteOptions = {}) {
    if (this.sealed)
      throw new Error(`A write to ${op.table} after the step's change set was built (ADR 250 decision 15).`);
    if (Object.keys(op.values).length === 0) return;
    let rows = this.pending.get(op.table);
    if (!rows) this.pending.set(op.table, (rows = new Map()));
    const before = rows.get(op.id);
    const key = `${op.table}:${op.id}`;
    const provisional = this.provisional.get(key) ?? new Set<string>();
    for (const [c, v] of Object.entries(op.values)) {
      if (c === BOOKKEEPING) continue;
      if (
        before &&
        c in before &&
        !provisional.has(c) &&
        !sameValue({ storage: this.ctx.storage, table: op.table, column: c }, before[c], v)
      ) {
        throw new Error(`One step wrote ${op.table}.${c} of ${op.id} twice, with different values (ADR 157).`);
      }
      if (o.replan) provisional.add(c);
      else provisional.delete(c);
    }
    this.provisional.set(key, provisional);
    this.forward.push(op);
    rows.set(op.id, { ...before, ...op.values });
  }

  get isEmpty() {
    return this.forward.length === 0;
  }

  /** How many writes this step has made that change a row (one that changes nothing isn't made): a counter, read before and after a task's writes to know whether to sign it ([DATA-09]). */
  get writes(): number {
    return this.forward.length;
  }

  /** Inserts a row with a new (or given) id and returns the id. */
  insert(table: TableName, values: Row & NamedRow, id = this.ctx.ids()): string {
    refusePartialDateGroup(table, values);
    const key = `${table}:${id}`;
    if (!this.originals.has(key)) this.originals.set(key, { table, id, existed: false, values: {} });
    this.write({ type: 'upsert', table, id, values: { ...this.signed(table, values), isDeleted: 0 } });
    return id;
  }

  /**
   * Updates columns of an existing row: one stored, or written earlier in this transaction. Any other id is
   * refused, since storage would make a partial row of it (Q66, ADR 084); a write that may create uses `upsert`.
   */
  async update(table: TableName, id: string, values: Row & NamedRow, o: WriteOptions = {}): Promise<void> {
    refusePartialDateGroup(table, values);
    await this.capture(table, id, Object.keys(values));
    if (!this.originals.get(`${table}:${id}`)?.existed && !this.pending.get(table)?.has(id))
      throw new CoreError(NO_SUCH_ROW);
    this.write({ type: 'update', table, id, values: this.changed(table, id, this.signed(table, values)) }, o);
  }

  /** [DATA-09] Signs a row of a signed table alone: a task whose tags or values changed, in rows of their own. */
  async touch(table: TableName, id: string): Promise<void> {
    await this.update(table, id, { [BOOKKEEPING]: this.ctx.device });
  }

  /** Inserts or updates a row whose id is deterministic ([DATA-21], [DATA-25]). */
  async upsert(table: TableName, id: string, values: Row & NamedRow): Promise<void> {
    refusePartialDateGroup(table, values);
    await this.capture(table, id, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values: this.changed(table, id, this.signed(table, values)) });
  }

  /**
   * [DATA-09] A write to a signed table carries this context's device (a repair's is `repair`, ADR 087), unless it
   * names `updated_by` itself (undo, an import); `changed` keeps it only along with a change (R-85, Q46).
   */
  private signed(table: TableName, values: Row): Row {
    return isSigned(table) && !(BOOKKEEPING in values) ? { ...values, [BOOKKEEPING]: this.ctx.device } : values;
  }

  /**
   * Like `upsert`, for a row the caller has already read (`current`, or undefined when it doesn't
   * exist): its originals come from that, with no query (an import reads rows in chunks, ADR 063).
   */
  upsertKnown(table: TableName, id: string, values: Row, current: Row | undefined): void {
    this.remember(table, id, current, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values: this.changed(table, id, this.signed(table, values)) });
  }

  /**
   * [DATA-09] The values of a write to an existing row that change it: each compared with what the row
   * holds (as read, with this step's earlier writes over it); a group of columns that move together is
   * kept whole when any of them changes; `updated_by` along with a change, or alone when that is all the
   * write gives (a task signed because its tags or values changed, [DATA-09]) (ADR 084, §4 rule 1).
   */
  private changed(table: TableName, id: string, given: Row): Row {
    const original = this.originals.get(`${table}:${id}`);
    if (!original?.existed) return given;
    const now: Row = { ...original.values, ...this.pending.get(table)?.get(id) };
    const values: Row = { ...given, ...revivalOf(now, given) }; // [EXP-05] a row brought back loses its undone mark (ADR 089)
    const out: Row = {};
    for (const [c, v] of Object.entries(values))
      if (c !== BOOKKEEPING && !sameValue({ storage: this.ctx.storage, table, column: c }, now[c], v)) out[c] = v;
    for (const g of COLUMN_GROUPS)
      if (g.some((c) => c in out)) for (const c of g) if (c in values) out[c] = values[c] as SqlValue;
    const signOnly = Object.keys(values).every((c) => c === BOOKKEEPING);
    if (
      BOOKKEEPING in values &&
      (Object.keys(out).length ||
        (signOnly &&
          !sameValue({ storage: this.ctx.storage, table, column: BOOKKEEPING }, now[BOOKKEEPING], values[BOOKKEEPING])))
    )
      out[BOOKKEEPING] = values[BOOKKEEPING] as SqlValue;
    return out;
  }

  /**
   * B-86: the rows of `ids` the caller has read in one go (`readAheadTx`; an id with no row, none), remembered as
   * `update` or `upsert` would read each: a write over a branch or a list then reads it in a query per `IN_CHUNK`, not
   * one per row. A row already touched keeps its originals (`remember`).
   */
  readAhead(table: TableName, ids: readonly string[], rows: readonly Row[]): void {
    const byId = new Map(rows.map((r) => [String(r.id), r]));
    for (const id of ids) {
      const row = byId.get(id);
      this.remember(table, id, row, []);
      if (row) this.ahead.set(`${table}:${id}`, row);
    }
  }

  /** A row `readAhead` was handed, as stored before this step (this step's writes aren't in it): a later read of it in the step needs no query (B-99). */
  storedAhead(table: TableName, id: string): Row | undefined {
    return this.ahead.get(`${table}:${id}`);
  }

  private async capture(table: TableName, id: string, columns: string[]) {
    if (this.originals.has(`${table}:${id}`)) return this.remember(table, id, undefined, columns);
    const [row] = await this.ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id = ?`, params: [id] });
    this.remember(table, id, row, columns);
  }

  /** Records a row's originals the first time it is touched (from `row` as read); later touches add columns. */
  private remember(table: TableName, id: string, row: Row | undefined, columns: string[]) {
    const key = `${table}:${id}`;
    let original = this.originals.get(key);
    if (!original) {
      original = { table, id, existed: row !== undefined, values: {} };
      this.originals.set(key, original);
      if (row) for (const [c, v] of Object.entries(row)) original.values[c] = v as SqlValue;
    }
    // A written column the stored row doesn't have yet held nothing before.
    if (original.existed) for (const c of columns) if (!(c in original.values)) original.values[c] = null;
  }

  private rows(): RowChange[] {
    // A row read but left as it was (every value it was given was already there) is no part of the step.
    return [...this.originals.values()]
      .filter((o) => this.pending.get(o.table)?.has(o.id))
      .map((o) => ({
        table: o.table,
        id: o.id,
        created: !o.existed,
        after: { ...this.pending.get(o.table)?.get(o.id) },
        original: o.values,
      }));
  }

  /** Builds the step's change set, seals the step, and commits the set's writes with what `commitWith` adds to them. */
  async commit(completions: readonly Completion[], commitWith?: CommitWith<ChangeSet>): Promise<ChangeSet> {
    this.sealed = true;
    const set: ChangeSet = { forward: [...this.forward], rows: this.rows(), completions };
    const local = commitWith ? await commitWith(set as DeepReadonly<ChangeSet>) : [];
    if (set.forward.length || local.length) await this.ctx.storage.mutate([...set.forward, ...local]);
    return set;
  }
}

/**
 * Runs `fn` in a transaction, then the writer of completions over what it recorded ([DATA-58]) and the writer of
 * decisions ([DATA-63]), and commits it as one change set, with the local rows `commitWith` adds, or none of it when
 * `commitWith` refuses. A recorded completion the writer didn't write fails the step (E-08).
 */
export async function inTx(
  ctx: StepContext,
  fn: (tx: Tx) => Promise<void>,
  o: { commitWith?: CommitWith<ChangeSet> } = {},
): Promise<ChangeSet> {
  const tx = new Tx(ctx);
  await fn(tx);
  const completions = tx.completing.length ? await ctx.writeCompletions(tx, ctx) : [];
  const written = new Set(completions.map((c) => c.id));
  const unwritten = tx.completing.filter((id) => !written.has(id));
  if (unwritten.length)
    throw new Error(`The step recorded completions nothing wrote: ${unwritten.join(', ')} (ADR 200 decision 26).`);
  if (tx.deciding.size) await ctx.writeDecisions(tx); // after the completions: a column they wrote stands
  return tx.commit(completions, o.commitWith);
}
