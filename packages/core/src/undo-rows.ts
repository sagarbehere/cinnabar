// Undo and redo under sync ([CMD-15], [CMD-17], [CMD-46], ADR 080): what each writes, row by row.
// A row is put back only while it still holds what the step being undone (or redone) left; one that
// changed since, on another device, by a repair or by anything else this device has received, is
// kept as it is. Columns that move together are compared together (`docs/architecture.md` §4 rule 6).
import type { MutationOp, Row, TableName } from '@cinnabar/storage/adapter';
import { inChunks, rowsWithIds } from './chunks';
import type { CommitWith, DeepReadonly } from './commit-hook';
import type { CoreContext } from './context';
import { isSigned, TASK_ROW_TABLES } from './tables';
import { notDeleted, removedForGood, revivedCreation, taskIs } from './lifecycle';
import { BOOKKEEPING, COLUMN_GROUPS, leftAs, sameValue, type ChangeSet, type RowChange } from './tx';
import { groupBy } from './group-by';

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
  for (const g of COLUMN_GROUPS) if (g.some((c) => out.has(c))) for (const c of g) out.add(c);
  return [...out];
}

/** The rows as stored now, by `table:id`. */
async function storedNow(ctx: CoreContext, rows: readonly RowChange[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const [table, ids] of groupBy(
    rows,
    (r) => r.table,
    (r) => r.id,
  )) {
    for (const row of await rowsWithIds(ctx, table, ids)) out.set(`${table}:${String(row.id)}`, row);
  }
  return out;
}

/** Whether `stored` still holds, in every compared column, what `expected` says (columns it doesn't name: as in `original`). */
function unchanged(ctx: CoreContext, r: RowChange, stored: Row | undefined, expected: Row): boolean {
  if (!stored) return false;
  return comparedColumns(expected).every((c) =>
    sameValue(
      { storage: ctx.storage, table: r.table, column: c },
      stored[c],
      c in expected ? expected[c] : (r.original[c] ?? null),
    ),
  );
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
  const children = await inChunks(candidates, (chunk, marks) =>
    ctx.storage.query<{ id: string; parent_id: string }>({
      sql: `SELECT id, parent_id FROM task WHERE parent_id IN (${marks}) AND ${taskIs('live')}`,
      params: chunk,
    }),
  );
  for (let changed = true; changed;) {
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
  if (isSigned(r.table)) values[BOOKKEEPING] = ctx.device;
  return values;
}

/** [AGENT-45] The write that puts row `r` back at `at`, as `revert` makes it: what the agent's ceiling charges a step for its undo. */
export const undoOp = (ctx: CoreContext, r: RowChange, at: string): MutationOp => ({
  type: 'update',
  table: r.table,
  id: r.id,
  values: undoValues(ctx, r, at),
});

/** The change set holding only `rows` of `set`. */
function only(set: ChangeSet, rows: readonly RowChange[]): ChangeSet {
  const keys = new Set(rows.map(keyOf));
  return { forward: set.forward.filter((op) => keys.has(`${op.table}:${op.id}`)), rows: [...rows], completions: [] }; // [DATA-58] an undo or redo completes nothing
}

/** The task a row belongs to: a task row its own, a tag, value or option row its task's; null for any other table. */
export function taskOf(r: RowChange): string | null {
  if (r.table === 'task') return r.id;
  if (!(TASK_ROW_TABLES as readonly string[]).includes(r.table)) return null;
  const id = leftAs(r, 'task_id');
  return typeof id === 'string' ? id : null;
}

/** [CMD-15] The tasks given a tag, value or option since the step: a live row of theirs the step didn't write. */
async function addedToSince(ctx: CoreContext, set: ChangeSet, tasks: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!tasks.length) return out;
  const own = new Set(set.rows.map(keyOf));
  for (const table of TASK_ROW_TABLES) {
    const rows = await inChunks(tasks, (chunk, marks) =>
      ctx.storage.query<{ id: string; task_id: string }>({
        sql: `SELECT id, task_id FROM ${table} WHERE task_id IN (${marks}) AND ${notDeleted()}`,
        params: chunk,
      }),
    );
    for (const row of rows) if (!own.has(`${table}:${row.id}`)) out.add(row.task_id);
  }
  return out;
}

/** The task rows' parents as the step found them (as it left them, for a row it made). */
function parentsOf(rows: readonly RowChange[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const r of rows) {
    if (r.table !== 'task') continue;
    const parent = r.created ? r.after.parent_id : r.original.parent_id;
    out.set(r.id, typeof parent === 'string' ? parent : null);
  }
  return out;
}

/**
 * [DATA-60] The series of the step each of its task rows belongs to, for the series it moved forward (a row it found and
 * wrote a count to, [DATA-17]; never one it made, as an import of a series with its history does): the series itself,
 * each copy written of it, made or rewritten (`repeat_of`, [DATA-57]), and each task of the step below the series (its
 * subtasks reset with it, and the subtask each copy was made from, `copy_of`, even below an open subtask the step didn't
 * write). Read from the rows alone, so a redo's step is judged the same. One walk up per row, each step of it remembered.
 */
function completionUnits(rows: readonly RowChange[]): Map<string, string> {
  // a move forward or a skip writes the count without the rule; setting or removing a repeat, or an import, writes both
  const moved = new Set(
    rows
      .filter((r) => r.table === 'task' && !r.created && 'repeat_done' in r.after && !('recurrence' in r.after))
      .map((r) => r.id),
  );
  const out = new Map<string, string | null>();
  if (!moved.size) return new Map();
  // each copy's subtask belongs to its series, though the open subtask above it may not be in the step
  for (const r of rows) {
    const [of, copyOf] = [leftAs(r, 'repeat_of'), leftAs(r, 'copy_of')];
    if (r.table === 'task' && typeof of === 'string' && moved.has(of) && typeof copyOf === 'string')
      out.set(copyOf, of);
  }
  const parents = parentsOf(rows);
  const seriesAbove = (id: string): string | null => {
    const path: string[] = [];
    let at: string | null = id;
    while (at !== null && !moved.has(at) && !out.has(at) && path.length <= parents.size) {
      path.push(at);
      at = parents.get(at) ?? null;
    }
    const found = at === null ? null : moved.has(at) ? at : (out.get(at) ?? null);
    for (const p of path) out.set(p, found);
    return found;
  };
  const units = new Map<string, string>();
  for (const r of rows) {
    if (r.table !== 'task') continue;
    const of = leftAs(r, 'repeat_of');
    const series = moved.has(r.id) ? r.id : typeof of === 'string' && moved.has(of) ? of : seriesAbove(r.id);
    if (series !== null) units.set(r.id, series);
  }
  return units;
}

/** [DATA-60] `kept`, and every row of a series' unit any row of which it holds: a completion is taken back whole or not at all. */
function wholeUnits(rows: readonly RowChange[], kept: Set<RowChange>): Set<RowChange> {
  const units = completionUnits(rows);
  const seriesOf = (r: RowChange) => units.get(taskOf(r) ?? '');
  const keptSeries = new Set([...kept].map(seriesOf).filter((s): s is string => s !== undefined));
  for (const r of rows) if (keptSeries.has(seriesOf(r) ?? '')) kept.add(r);
  return kept;
}

/**
 * [CMD-15] The rows an undo keeps as they are: each changed since; a created task changed since, given a tag, value or
 * option since, or with a subtask left under it, with the rows the step made on it; and, when any row of a completion
 * that moved a series forward is kept, all of that completion's rows ([DATA-60]).
 */
async function rowsKept(ctx: CoreContext, set: ChangeSet, fits: (r: RowChange) => boolean): Promise<Set<RowChange>> {
  const changed = new Set(set.rows.filter((r) => !fits(r)));
  const touched = new Set([...changed].map(taskOf).filter((id): id is string => id !== null));
  const created = set.rows.filter((r) => r.created && r.table === 'task').map((r) => r.id);
  const added = await addedToSince(ctx, set, created);
  const removing = await createdTasksToRemove(
    ctx,
    created.filter((id) => !touched.has(id) && !added.has(id)),
  );
  const createdSet = new Set(created);
  const keptTask = (id: string | null) => id !== null && createdSet.has(id) && !removing.has(id);
  const kept = new Set([
    ...changed,
    ...set.rows.filter((r) => keptTask(taskOf(r)) && (r.created || r.table === 'task')),
  ]);
  return wholeUnits(set.rows, kept);
}

/**
 * [CMD-15] Undoes a change set, as one transaction: each row that still holds what the step left is
 * put back (a created row removed for good, at the time of the undo); the rows `rowsKept` names stay as they are.
 * `commitWith` adds local rows to the undo's commit (alone when every row is kept), or refuses it, undoing nothing.
 */
export async function revert(
  ctx: CoreContext,
  set: ChangeSet,
  o: { commitWith?: CommitWith<UndoOutcome> } = {},
): Promise<UndoOutcome> {
  const now = await storedNow(ctx, set.rows);
  const keep = await rowsKept(ctx, set, (r) => unchanged(ctx, r, now.get(keyOf(r)), r.after));
  const at = ctx.clock.now();
  const applied: RowChange[] = [];
  const kept: RowChange[] = [];
  const undone: UndoneRow[] = [];
  const ops: MutationOp[] = [];
  for (const r of [...set.rows].reverse()) {
    if (keep.has(r)) {
      kept.push(r);
      continue;
    }
    const op = undoOp(ctx, r, at);
    ops.push(op);
    undone.push({ change: r, wrote: op.values });
    applied.push(r);
  }
  // newest first above (each row's undo before the rows it was written after); in the step's own order below
  const outcome = { applied: only(set, applied.reverse()), undone: undone.reverse(), kept: kept.reverse() };
  // [SYNC-02] what the hook adds commits with the undo's writes, alone when every row is kept; its refusal writes nothing
  const local = o.commitWith ? await o.commitWith(outcome as DeepReadonly<UndoOutcome>) : [];
  if (ops.length || local.length) await ctx.storage.mutate([...ops, ...local]);
  return outcome;
}

/**
 * [CMD-17] Redoes what an undo put back: each row that still holds what the undo wrote gets the
 * step's values again (a created row live again under them), signed by this device; the rest are kept.
 */
export async function reapply(ctx: CoreContext, undone: readonly UndoneRow[]): Promise<RedoOutcome> {
  const rows = undone.map((u) => u.change);
  const now = await storedNow(ctx, rows);
  const keep = wholeUnits(
    rows,
    new Set(undone.filter((u) => !unchanged(ctx, u.change, now.get(keyOf(u.change)), u.wrote)).map((u) => u.change)),
  ); // [DATA-60] a completion redone whole or not at all, as it is undone
  const applied: RowChange[] = [];
  const kept: RowChange[] = [];
  const ops: MutationOp[] = [];
  for (const { change: r } of undone) {
    if (keep.has(r)) {
      kept.push(r);
      continue;
    }
    const values: Row = { ...(r.created ? revivedCreation(r.table) : {}), ...r.after };
    if (isSigned(r.table)) values[BOOKKEEPING] = ctx.device;
    ops.push({ type: r.created ? 'upsert' : 'update', table: r.table, id: r.id, values });
    applied.push(r);
  }
  if (ops.length) await ctx.storage.mutate(ops);
  return { applied: { forward: ops, rows: applied, completions: [] }, kept };
}

/** [CMD-46] How many tasks the kept rows belong to (a tag or a value counts for its task), and whether other rows were kept too. */
export function keptSummary(kept: readonly RowChange[]): { tasks: number; other: boolean } {
  const tasks = new Set<string>();
  let other = false;
  for (const r of kept) {
    const task = taskOf(r);
    if (task) tasks.add(task);
    else other = true;
  }
  return { tasks: tasks.size, other };
}
