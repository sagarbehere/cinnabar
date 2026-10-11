// Records a set of writes and what they changed, then applies them in one storage transaction.
// Undo and redo work out their writes from that record when they run ([CMD-15], [CMD-16], ADR 080).
import type { MutationOp, Row, SqlValue, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { removedForGood, revived } from './lifecycle';

/** One row a command touched: whether it created it, and what the columns it wrote held before. */
export interface RowChange {
  table: TableName;
  id: string;
  created: boolean;
  /** For a row that existed: each column the command wrote, as it was before (empty for a created row). */
  before: Row;
}

/** What one user action did. Replaying `forward` is idempotent (inserts are upserts). */
export interface ChangeSet {
  forward: MutationOp[];
  /** The rows touched, in the order first touched. */
  rows: RowChange[];
}

const opRowId = (op: MutationOp) => String(op.type === 'insert' ? op.values.id : op.id);

export class Tx {
  private readonly forward: MutationOp[] = [];
  /** Original values of each touched row's columns, captured before the first write. */
  private readonly originals = new Map<string, { table: TableName; id: string; existed: boolean; values: Row }>();
  /** Each written row's values so far, by table and id: what the rows will hold once this applies. */
  private readonly pending = new Map<TableName, Map<string, Row>>();

  constructor(private readonly ctx: CoreContext) {}

  /**
   * The rows of `table` this transaction has written so far, with the values written and whether it
   * created them: what a read planning the next write must lay over the stored rows (ADR 081).
   */
  written(table: TableName): ReadonlyMap<string, { values: Row; created: boolean }> {
    const out = new Map<string, { values: Row; created: boolean }>();
    for (const [id, values] of this.pending.get(table) ?? []) out.set(id, { values, created: this.originals.get(`${table}:${id}`)?.existed === false });
    return out;
  }

  private write(op: MutationOp & { id: string }) {
    this.forward.push(op);
    let rows = this.pending.get(op.table);
    if (!rows) this.pending.set(op.table, (rows = new Map()));
    rows.set(op.id, { ...rows.get(op.id), ...op.values });
  }

  get isEmpty() {
    return this.forward.length === 0;
  }

  /** Inserts a row with a new (or given) id and returns the id. */
  insert(table: TableName, values: Row, id = this.ctx.ids()): string {
    const key = `${table}:${id}`;
    if (!this.originals.has(key)) this.originals.set(key, { table, id, existed: false, values: {} });
    this.write({ type: 'upsert', table, id, values: { ...values, isDeleted: 0 } });
    return id;
  }

  /** Updates columns of an existing row. */
  async update(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, Object.keys(values));
    this.write({ type: 'update', table, id, values });
  }

  /** Inserts or updates a row whose id is deterministic ([DATA-21], [DATA-25]). */
  async upsert(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values });
  }

  /**
   * Like `upsert`, for a row the caller has already read (`current`, or undefined when it doesn't
   * exist): its originals come from that, with no query (an import reads rows in chunks, ADR 063).
   */
  upsertKnown(table: TableName, id: string, values: Row, current: Row | undefined): void {
    this.remember(table, id, current, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values });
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
    // Columns first written by this transaction on a row it created stay out of the inverse.
    if (original.existed) for (const c of columns) if (!(c in original.values)) original.values[c] = null;
  }

  private rows(): RowChange[] {
    return [...this.originals.values()].map((o) => {
      const before: Row = {};
      if (o.existed) {
        for (const op of this.forward) {
          if (op.table !== o.table || opRowId(op) !== o.id) continue;
          // A row written without isDeleted (e.g. by an import) has none; "not deleted" is 0, and Evolu won't store null there.
          for (const c of Object.keys(op.values)) before[c] = o.values[c] ?? (c === 'isDeleted' ? 0 : null);
        }
      }
      return { table: o.table, id: o.id, created: !o.existed, before };
    });
  }

  async commit(): Promise<ChangeSet> {
    const set: ChangeSet = { forward: [...this.forward], rows: this.rows() };
    if (set.forward.length) await this.ctx.storage.mutate(set.forward);
    return set;
  }
}

/**
 * [CMD-15] Undoes a change set, as one transaction: each row it changed gets back what it held, and a
 * row it created is removed for good at the time of the undo, so a task never lands in the Trash
 * (ADR 080). The writes are worked out now, not when the command ran.
 */
export async function revert(ctx: CoreContext, set: ChangeSet): Promise<void> {
  const now = ctx.clock.now();
  const ops = [...set.rows].reverse().map((r): MutationOp => ({
    type: 'update', table: r.table, id: r.id, values: r.created ? removedForGood(r.table, now) : r.before,
  }));
  await ctx.storage.mutate(ops);
}

/**
 * [CMD-17] Redoes a change set: its writes again, with each created row live again under them, so
 * nothing of the undo's removal is left (ADR 080).
 */
export async function reapply(ctx: CoreContext, set: ChangeSet): Promise<void> {
  const created = new Map(set.rows.filter((r) => r.created).map((r) => [`${r.table}:${r.id}`, r.table]));
  const ops = set.forward.map((op): MutationOp => {
    const key = `${op.table}:${opRowId(op)}`;
    const table = created.get(key);
    if (table === undefined) return op;
    created.delete(key); // only the write that created it: later ones in the set apply as they were
    return { ...op, values: { ...revived(table), ...op.values } };
  });
  await ctx.storage.mutate(ops);
}
