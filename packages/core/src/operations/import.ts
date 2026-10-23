// Importing an export ([EXP-02], [EXP-03], [EXP-05], [EXP-07], ADR 063, ADR 077): an operation that
// runs inside the caller's transaction, so an import is one undo step.
import { isRecord, ordinal } from '@cinnabar/filter';
import { type Row, type TableName } from '@cinnabar/storage/adapter';
import { EXPORT_FORMAT } from '../app-info';
import { CoreError, type CoreContext } from '../context';
import { type ExportFile, type ImportResult, notAnExport, unknownTables } from '../export';
import { SYNCED_TABLES } from '../tables';
import { creationUndone, isLiveRow, revivedCreation, taskIs } from '../lifecycle';
import { loadProperties, rowsWithIds } from '../query';
import type { Tx } from '../tx';
import { HELD_TABLES, importProblems, refusalText, treeTask, type HeldRows, type TreeTask } from './import-checks';

/** When a row last changed, by the storage's own columns (ADR 057). */
const stamp = (ctx: CoreContext, r: Row) => String(r[ctx.storage.columns.changed] ?? r[ctx.storage.columns.created] ?? '');

/** [EXP-06] How many rows of a table in the file are live (ADR 082). */
const live = (table: TableName, rows: readonly Row[] = []) => rows.filter((r) => isLiveRow(table, r)).length;

/** A file's row as the values to write: without the id and the columns the storage writes itself (ADR 057). */
function importedValues(ctx: CoreContext, r: Row): Row {
  const { managed } = ctx.storage.columns;
  const values: Row = {};
  for (const [k, v] of Object.entries(r)) if (k !== 'id' && !managed.includes(k)) values[k] = v;
  return values;
}

type Mode = 'empty' | 'merge';
type Tally = Pick<ImportResult, 'inserted' | 'updated' | 'skipped'>;


/** The file's text read as JSON; text that isn't JSON is no export ([EXP-08], R-74). */
function parsedFile(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw notAnExport();
  }
}

/** The file, if it is an export this version reads; throws otherwise ([EXP-08]). */
function exportFile(text: string): ExportFile {
  const data = parsedFile(text) as Partial<ExportFile> | null;
  const format = String(data?.format);
  const known = format === EXPORT_FORMAT;
  if (!known || data?.version !== 1 || typeof data.tables !== 'object' || data.tables === null) {
    throw notAnExport();
  }
  const unknown = Object.keys(data.tables).filter((t) => !(SYNCED_TABLES as readonly string[]).includes(t)).sort(ordinal);
  if (unknown.length) throw unknownTables(unknown); // [EXP-08] nothing is dropped silently (R-173)
  if (!Object.values(data.tables).every((rows) => Array.isArray(rows) && rows.every(isRecord))) throw notAnExport();
  return data as ExportFile;
}

/** [EXP-10] The file's tasks not deleted, as [EXP-06] counts them; none when it isn't an export this version reads. */
export function fileTaskCount(text: string): number | undefined {
  try {
    return live('task', exportFile(text).tables.task);
  } catch (e) {
    if (e instanceof CoreError) return undefined; // [EXP-08] the import refuses it at once, saying why
    throw e;
  }
}

/** The rows of `table` this account already has with these ids, by id. */
const existingRows = async (ctx: CoreContext, table: TableName, ids: readonly string[]): Promise<Map<string, Row>> =>
  new Map((await rowsWithIds(ctx, table, ids)).map((r) => [String(r.id), r]));

/** [EXP-05] A stored row the file's row would meet: none when there is none, or its creation was undone (ADR 080 decision 7). */
const currentOf = (stored: Row | undefined): Row | undefined => (stored && !creationUndone(stored) ? stored : undefined);

/**
 * [EXP-05] Whether the file's row is written: a merge keeps the newer row; [EXP-02] an empty account holds only what the app
 * made for itself (built-in views, settings), so the file's rows replace them.
 */
const written = (ctx: CoreContext, r: Row, current: Row | undefined, mode: Mode): boolean =>
  !(current && mode === 'merge' && stamp(ctx, r) <= stamp(ctx, current));

/**
 * [TREE-01] The live tasks before a merge, and the ones it would leave: the stored live ones, with the file's task rows that would
 * be written laid over them (a live row placed, a deleted one taken out), by `written`'s rule (R-217). An empty account's are the file's own.
 */
async function treeAfter(ctx: CoreContext, rows: readonly Row[], mode: Mode): Promise<{ before: TreeTask[]; after: TreeTask[] } | undefined> {
  if (mode !== 'merge') return undefined;
  const before = (await ctx.storage.query<Row>({ sql: `SELECT id, parent_id, title FROM task WHERE ${taskIs('live')}`, params: [] })).map(treeTask);
  const tree = new Map(before.map((t) => [t.id, t]));
  for (const r of await writtenRows(ctx, 'task', rows, mode)) {
    if (isLiveRow('task', r)) tree.set(String(r.id), treeTask(r));
    else tree.delete(String(r.id));
  }
  return { before, after: [...tree.values()] };
}

/** The rows of `table` in `file` a merge would write over the stored ones (newer, or missing, [EXP-03]). */
async function writtenRows(ctx: CoreContext, table: TableName, rows: readonly Row[], mode: Mode): Promise<Row[]> {
  const existing = await existingRows(ctx, table, rows.map((r) => String(r.id)));
  return rows.filter((r) => written(ctx, r, currentOf(existing.get(String(r.id))), mode));
}

/**
 * [EXP-09] B-57: in a merge, the live rows of a task's values, tags and options the import would leave, for the tasks
 * the file holds them for, before and after: the stored ones, and those with the rows it writes laid over them by id,
 * as `treeAfter` does for the depth check (review F1 of 0824cff, d66220a, e75114a, fa5fe64). Without a merge, none.
 */
async function heldAfter(ctx: CoreContext, file: ExportFile, mode: Mode): Promise<Partial<Record<TableName, HeldRows>> | undefined> {
  if (mode !== 'merge') return undefined;
  const out: Partial<Record<TableName, HeldRows>> = {};
  for (const table of HELD_TABLES) {
    const fileRows = (file.tables[table] ?? []) as Row[];
    const tasks = JSON.stringify([...new Set(fileRows.map((r) => String(r.task_id)))]);
    const before = (await ctx.storage.query<Row>({ sql: `SELECT * FROM ${table} WHERE task_id IN (SELECT value FROM json_each(?))`, params: [tasks] }))
      .filter((r) => isLiveRow(table, r));
    const rows = new Map(before.map((r) => [String(r.id), r]));
    for (const r of await writtenRows(ctx, table, fileRows, mode)) {
      if (isLiveRow(table, r)) rows.set(String(r.id), r);
      else rows.delete(String(r.id));
    }
    out[table] = { before, after: [...rows.values()] };
  }
  return out;
}

/** Writes one table's rows into `tx` and counts what happened to them. */
async function importTable(tx: Tx, ctx: CoreContext, part: { table: TableName; rows: readonly Row[]; mode: Mode; tally: Tally }): Promise<void> {
  const { table, rows, mode, tally } = part; // a list of rows: `exportFile` refused any other shape
  const existing = await existingRows(ctx, table, rows.map((r) => String(r.id)));
  for (const r of rows) {
    const id = String(r.id);
    const stored = existing.get(id);
    // [EXP-05] A row whose creation was undone counts as missing, so merging a file again after
    // undoing its import brings it back (ADR 080 decision 7); its lifecycle is the file's.
    const current = currentOf(stored);
    if (!written(ctx, r, current, mode)) {
      tally.skipped++;
      continue;
    }
    const values = importedValues(ctx, r);
    tx.upsertKnown(table, id, stored && !current ? { ...revivedCreation(table), ...values } : values, stored);
    if (current) tally.updated++;
    else tally.inserted++;
  }
}

/**
 * Imports an export into `tx`, keeping ids: one undo step ([EXP-07], ADR 063). `empty` requires an
 * account without live tasks ([EXP-02]); `merge` inserts missing rows and overwrites an existing row
 * only with a newer one ([EXP-03], [EXP-05]).
 */
export async function importData(tx: Tx, ctx: CoreContext, input: { text: string; mode: Mode }): Promise<ImportResult> {
  const { mode } = input;
  const data = exportFile(input.text);
  // [EXP-09] Every row through core's checks first; a file with any problem writes nothing (ADR 088).
  const tree = await treeAfter(ctx, data.tables.task ?? [], mode);
  const held = await heldAfter(ctx, data, mode);
  const problems = importProblems(data, await loadProperties(ctx), SYNCED_TABLES, tree && held && { ...tree, held });
  if (problems.length) throw new CoreError(refusalText(problems));
  if (mode === 'empty') {
    const [row] = await ctx.storage.query<{ n: number }>({ sql: `SELECT count(*) AS n FROM task WHERE ${taskIs('live')}`, params: [] });
    if ((row?.n ?? 0) > 0) throw new CoreError('This account already has tasks; use merge instead.');
  }
  const tally: Tally = { inserted: 0, updated: 0, skipped: 0 };
  for (const table of SYNCED_TABLES) await importTable(tx, ctx, { table, rows: data.tables[table] ?? [], mode, tally });
  const counts = { tasks: live('task', data.tables.task), views: live('view', data.tables.view), properties: live('property_def', data.tables.property_def) };
  return { mode, ...tally, counts };
}
