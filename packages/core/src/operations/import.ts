// Importing an export ([EXP-02], [EXP-03], [EXP-05], [EXP-07], ADR 063, ADR 077): an operation that
// runs inside the caller's transaction, so an import is one undo step.
import { parsedJson } from '../json';
import { isRecord, ordinal } from '@cinnabar/filter';
import { type Row, type TableName } from '@cinnabar/storage/adapter';
import { EXPORT_FORMAT } from '../app-info';
import { CoreError, type CoreContext } from '../context';
import { type ExportFile, type ImportResult, notAnExport, unknownFields, unknownTables } from '../export';
import { copiedValues, newerColumns, SYNCED_TABLES } from '../tables';
import { withKindAsStored } from '../task-kind';
import { creationUndone, isLiveRow, revivedCreation, taskIs } from '../lifecycle';
import { rowsWithIds } from '../chunks';
import { loadProperties } from '../query';
import type { Tx } from '../tx';
import { importProblems, refusalText, treeTask, type TreeTask } from './import-checks';
import { formulaIdOf } from '../ids';
import { keyedProperty, keyRenames, liveKeyedProperties } from '../repairs/keys';

/** When a row last changed, by the storage's own columns (ADR 057). */
const stamp = (ctx: CoreContext, r: Row) =>
  String(r[ctx.storage.columns.changed] ?? r[ctx.storage.columns.created] ?? '');

/** [EXP-06] How many rows of a table in the file are live (ADR 082). */
const live = (table: TableName, rows: readonly Row[] = []) => rows.filter((r) => isLiveRow(table, r)).length;

type Mode = 'empty' | 'merge';
type Tally = Pick<ImportResult, 'inserted' | 'updated' | 'skipped'>;

/** The file's text read as JSON; text that isn't JSON is no export ([EXP-08], R-74). */
function parsedFile(text: string): unknown {
  const parsed = parsedJson(text);
  if (!parsed) throw notAnExport();
  return parsed.value;
}

/** The file, if it is an export this version reads; throws otherwise ([EXP-08]). */
function exportFile(text: string): ExportFile {
  const data = parsedFile(text) as Partial<ExportFile> | null;
  const format = String(data?.format);
  const known = format === EXPORT_FORMAT;
  if (!known || data?.version !== 1 || typeof data.tables !== 'object' || data.tables === null) {
    throw notAnExport();
  }
  const unknown = Object.keys(data.tables)
    .filter((t) => !(SYNCED_TABLES as readonly string[]).includes(t))
    .sort(ordinal);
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
const currentOf = (stored: Row | undefined): Row | undefined =>
  stored && !creationUndone(stored) ? stored : undefined;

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
async function treeAfter(
  ctx: CoreContext,
  rows: readonly Row[],
  mode: Mode,
): Promise<{ before: TreeTask[]; after: TreeTask[] } | undefined> {
  if (mode !== 'merge') return undefined;
  const before = (
    await ctx.storage.query<Row>({ sql: `SELECT id, parent_id, title FROM task WHERE ${taskIs('live')}`, params: [] })
  ).map(treeTask);
  const tree = new Map(before.map((t) => [t.id, t]));
  for (const r of await writtenRows(ctx, 'task', rows, mode)) {
    if (isLiveRow('task', r)) tree.set(String(r.id), treeTask(r));
    else tree.delete(String(r.id));
  }
  return { before, after: [...tree.values()] };
}

/** The rows of `table` in `file` a merge would write over the stored ones (newer, or missing, [EXP-03]). */
async function writtenRows(ctx: CoreContext, table: TableName, rows: readonly Row[], mode: Mode): Promise<Row[]> {
  const existing = await existingRows(
    ctx,
    table,
    rows.map((r) => String(r.id)),
  );
  return rows.filter((r) => written(ctx, r, currentOf(existing.get(String(r.id))), mode));
}

/**
 * [DATA-39] the keys the import would leave on two live properties, renamed by the repair's rule: the stored live
 * properties with the file's rows that would be written laid over them (by `written`'s rule, as `treeAfter`'s tasks).
 */
async function keyRenamesAfter(ctx: CoreContext, rows: readonly Row[], mode: Mode) {
  const after = new Map((await liveKeyedProperties(ctx)).map((p) => [p.id, p]));
  const written = await writtenRows(ctx, 'property_def', rows, mode);
  for (const r of written) {
    const id = String(r.id);
    if (isLiveRow('property_def', r)) after.set(id, keyedProperty(r));
    else after.delete(id);
  }
  const renames = keyRenames([...after.values()].sort((a, b) => ordinal(a.id, b.id)));
  // the file's only when its row is written: an older copy of a stored property is skipped, so the stored row is renamed
  const fromFile = new Set(written.map((r) => String(r.id)));
  return renames.map((k) => ({
    ...k,
    keptFromFile: fromFile.has(k.keptId),
    renamed: k.renamed.map((p) => ({ ...p, fromFile: fromFile.has(p.id) })),
  }));
}

/** Writes one table's rows into `tx` and counts what happened to them. */
async function importTable(
  tx: Tx,
  ctx: CoreContext,
  part: { table: TableName; rows: readonly Row[]; mode: Mode; tally: Tally },
): Promise<void> {
  const { table, rows, mode, tally } = part; // a list of rows: `exportFile` refused any other shape
  const existing = await existingRows(
    ctx,
    table,
    rows.map((r) => String(r.id)),
  );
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
    // [DATA-69] a task's kind is written only for a reminder, or over a stored one (ADR 260 decision 14)
    // [DATA-23] a column this version doesn't know, null in every row (`importData` refused one holding a value), left out
    const values =
      table === 'task'
        ? withKindAsStored(copiedValues(ctx.storage, table, r), stored)
        : copiedValues(ctx.storage, table, r);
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
  // [EXP-08] [DATA-23] a column this version doesn't know is newer data where a row holds a value in it: nothing is
  // dropped silently; one that is null in every row holds nothing, so it is left out
  const newer = SYNCED_TABLES.flatMap((t) => (data.tables[t] ?? []).flatMap((r) => newerColumns(ctx.storage, t, r)));
  if (newer.length) throw unknownFields([...new Set(newer)].sort(ordinal));
  // [EXP-09] Every row through core's checks first; a file with any problem writes nothing (ADR 088).
  const tree = await treeAfter(ctx, data.tables.task ?? [], mode);
  const problems = importProblems(data, await loadProperties(ctx), SYNCED_TABLES, {
    idOf: (table, row) => formulaIdOf(ctx, table, row),
    ...(tree ? { merged: tree } : {}),
  });
  if (problems.length) throw new CoreError(refusalText(problems));
  if (mode === 'empty') {
    const [row] = await ctx.storage.query<{ n: number }>({
      sql: `SELECT count(*) AS n FROM task WHERE ${taskIs('live')}`,
      params: [],
    });
    if ((row?.n ?? 0) > 0) throw new CoreError('This account already has tasks; use merge instead.');
  }
  // [DATA-39] a key the import would leave shared is renamed in this same step, so Undo reverts it with the
  // import: the file's row written renamed, or the account's own row updated (each row written once, ADR 157)
  const renames = await keyRenamesAfter(ctx, data.tables.property_def ?? [], mode);
  const renamedTo = new Map(renames.flatMap((k) => k.renamed.map((p) => [p.id, p] as const)));
  const rowsOf = (table: TableName): readonly Row[] => {
    const rows = data.tables[table] ?? [];
    if (table !== 'property_def') return rows;
    return rows.map((r) => {
      const to = renamedTo.get(String(r.id));
      return to?.fromFile ? { ...r, key: to.key, name: to.name } : r;
    });
  };
  const tally: Tally = { inserted: 0, updated: 0, skipped: 0 };
  for (const table of SYNCED_TABLES) await importTable(tx, ctx, { table, rows: rowsOf(table), mode, tally });
  for (const p of renamedTo.values())
    if (!p.fromFile) await tx.update('property_def', p.id, { key: p.key, name: p.name });
  const counts = {
    tasks: live('task', data.tables.task),
    views: live('view', data.tables.view),
    properties: live('property_def', data.tables.property_def),
  };
  const renamed = renames.flatMap((k) =>
    k.renamed.map((p) => ({
      key: k.key,
      kept: k.kept,
      keptFromFile: k.keptFromFile,
      now: p.name,
      fromFile: p.fromFile,
    })),
  );
  return { mode, ...tally, counts, renamed };
}
