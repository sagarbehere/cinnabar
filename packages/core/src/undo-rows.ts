// Undo and redo under sync ([CMD-15], [CMD-17], [CMD-46], ADR 080): what each writes, row by row.
// A row is put back only while it still holds what the step being undone (or redone) left; one that
// changed since, on another device, by a repair or by anything else this device has received, is
// kept as it is. Columns that move together are compared together (`docs/architecture.md` §4 rule 6).
import type { MutationOp, Row, SqlValue, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { removedForGood, revived, taskIs } from './lifecycle';
import type { ChangeSet, RowChange } from './tx';

/** Columns that move together: a change to one counts as a change to the group ([CMD-15]). */
const GROUPS: readonly (readonly string[])[] = [['isDeleted', 'deleted_at', 'purged_at'], ['status', 'completed_at'], ['parent_id', 'order_key']];
/** Who wrote last: never compared, and written by every undo and redo as this device ([DATA-09]). */
const BOOKKEEPING = 'updated_by';
/** Tables whose rows carry `updated_by` ([DATA-09]). */
const SIGNED: ReadonlySet<TableName> = new Set(['task']);

/** A row an undo put back, with the values it wrote there: what a redo must find before it re-applies the row. */
export interface UndoneRow {
  change: RowChange;
  wrote: Row;
}

/** What an undo did: the rows it put back (as a change set, and with what it wrote, for a redo) and those it kept. */
export interface UndoOutcome {
  applied: ChangeSet;
  undone: readonly UndoneRow[];
  kept: readonly RowChange[];
}

/** What a redo did: the rows it re-applied (a change set the next undo takes) and those it kept. */
export interface RedoOutcome {
  applied: ChangeSet;
  kept: readonly RowChange[];
}

const keyOf = (r: { table: TableName; id: string }) => `${r.table}:${r.id}`;

/** The columns compared for a row that should hold `values`: those named, minus bookkeeping, with their groups. */
function comparedColumns(values: Row): string[] {
  const out = new Set(Object.keys(values).filter((c) => c !== BOOKKEEPING));
  for (const g of GROUPS) if (g.some((c) => out.has(c))) for (const c of g) out.add(c);
  return [...out];
}

/** Two stored values that are the same, a missing value being null ([CMD-15]: compared as stored). */
const same = (a: SqlValue | undefined, b: SqlValue | undefined): boolean => (a ?? null) === (b ?? null);

/** Ids per query, as an import reads them (ADR 063). */
const CHUNK = 500;

/** The rows as stored now, by `table:id` (`CHUNK` ids per query). */
async function storedNow(ctx: CoreContext, rows: readonly RowChange[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  const byTable = new Map<TableName, string[]>();
  for (const r of rows) byTable.set(r.table, [...(byTable.get(r.table) ?? []), r.id]);
  for (const [table, ids] of byTable) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      const found = await ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id IN (${chunk.map(() => '?').join(', ')})`, params: chunk });
      for (const row of found) out.set(`${table}:${String(row.id)}`, row);
    }
  }
  return out;
}

/** Whether `stored` still holds, in every compared column, what `expected` says (columns it doesn't name: as in `original`). */
function unchanged(stored: Row | undefined, expected: Row, original: Row): boolean {
  if (!stored) return false;
  return comparedColumns(expected).every((c) => same(stored[c], c in expected ? expected[c] : (original[c] ?? null)));
}

/**
 * The tasks this step created that an undo removes: those unchanged since, less any with a live
 * subtask that stays (made since, or kept because it changed), until nothing changes; a task kept
 * keeps its parent too ([CMD-15]). Independent of the order the step wrote its rows in (an import
 * may write a subtask before its parent).
 */
async function createdTasksToRemove(ctx: CoreContext, candidates: readonly string[]): Promise<Set<string>> {
  const removing = new Set(candidates);
  if (!removing.size) return removing;
  const children: { id: string; parent_id: string }[] = [];
  for (let i = 0; i < candidates.length; i += CHUNK) {
    const chunk = candidates.slice(i, i + CHUNK);
    children.push(...(await ctx.storage.query<{ id: string; parent_id: string }>({
      sql: `SELECT id, parent_id FROM task WHERE parent_id IN (${chunk.map(() => '?').join(', ')}) AND ${taskIs('live')}`,
      params: chunk,
    })));
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const c of children) {
      if (removing.has(c.parent_id) && !removing.has(c.id)) {
        removing.delete(c.parent_id);
        changed = true;
      }
    }
  }
  return removing;
}

/** The values a row gets when put back: what the step found, or for a row it created, gone for good; signed by this device. */
function undoValues(ctx: CoreContext, r: RowChange, at: string): Row {
  const values: Row = r.created ? removedForGood(r.table, at) : {};
  if (!r.created) for (const c of Object.keys(r.after)) values[c] = r.original[c] ?? (c === 'isDeleted' ? 0 : null);
  if (SIGNED.has(r.table)) values[BOOKKEEPING] = ctx.device;
  return values;
}

/** The change set holding only `rows` of `set`. */
function only(set: ChangeSet, rows: readonly RowChange[]): ChangeSet {
  const keys = new Set(rows.map(keyOf));
  return { forward: set.forward.filter((op) => keys.has(`${op.table}:${String(op.type === 'insert' ? op.values.id : op.id)}`)), rows: [...rows] };
}

/**
 * [CMD-15] Undoes a change set, as one transaction: each row that still holds what the step left is
 * put back (a created row removed for good, at the time of the undo); each that changed since is kept.
 */
export async function revert(ctx: CoreContext, set: ChangeSet): Promise<UndoOutcome> {
  const now = await storedNow(ctx, set.rows);
  const fits = (r: RowChange) => unchanged(now.get(keyOf(r)), r.after, r.original);
  const removing = await createdTasksToRemove(ctx, set.rows.filter((r) => r.created && r.table === 'task' && fits(r)).map((r) => r.id));
  const at = ctx.clock.now();
  const applied: RowChange[] = [];
  const kept: RowChange[] = [];
  const undone: UndoneRow[] = [];
  const ops: MutationOp[] = [];
  for (const r of [...set.rows].reverse()) {
    if (!fits(r) || (r.created && r.table === 'task' && !removing.has(r.id))) {
      kept.push(r);
      continue;
    }
    const values = undoValues(ctx, r, at);
    ops.push({ type: 'update', table: r.table, id: r.id, values });
    undone.unshift({ change: r, wrote: values });
    applied.unshift(r);
  }
  if (ops.length) await ctx.storage.mutate(ops);
  return { applied: only(set, applied), undone, kept };
}

/**
 * [CMD-17] Redoes what an undo put back: each row that still holds what the undo wrote gets the
 * step's values again (a created row live again under them), signed by this device; the rest are kept.
 */
export async function reapply(ctx: CoreContext, undone: readonly UndoneRow[]): Promise<RedoOutcome> {
  const now = await storedNow(ctx, undone.map((u) => u.change));
  const applied: RowChange[] = [];
  const kept: RowChange[] = [];
  const ops: MutationOp[] = [];
  for (const { change: r, wrote } of undone) {
    if (!unchanged(now.get(keyOf(r)), wrote, r.original)) {
      kept.push(r);
      continue;
    }
    const values: Row = { ...(r.created ? revived(r.table) : {}), ...r.after };
    if (SIGNED.has(r.table)) values[BOOKKEEPING] = ctx.device;
    ops.push({ type: r.created ? 'upsert' : 'update', table: r.table, id: r.id, values });
    applied.push(r);
  }
  if (ops.length) await ctx.storage.mutate(ops);
  return { applied: { forward: ops, rows: applied }, kept };
}

/** [CMD-46] How many tasks the kept rows belong to (a tag or a value counts for its task), and whether other rows were kept too. */
export function keptSummary(kept: readonly RowChange[]): { tasks: number; other: boolean } {
  const tasks = new Set<string>();
  let other = false;
  for (const r of kept) {
    const task = r.table === 'task' ? r.id : ((r.after.task_id ?? r.original.task_id) as string | undefined);
    if (task) tasks.add(task);
    else other = true;
  }
  return { tasks: tasks.size, other };
}
