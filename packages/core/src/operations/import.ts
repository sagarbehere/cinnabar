// Importing an export ([EXP-02], [EXP-03], [EXP-05], [EXP-07], ADR 063, ADR 077): an operation that
// runs inside the caller's transaction, so an import is one undo step.
import { ordinal } from '@cinnabar/filter';
import { type Row, type TableName } from '@cinnabar/storage/adapter';
import { EXPORT_FORMAT } from '../app-info';
import { CoreError, type CoreContext } from '../context';
import { type ExportFile, type ImportResult, unknownTables } from '../export';
import { SYNCED_TABLES } from '../tables';
import { creationUndone, isLiveRow, revivedCreation, taskIs } from '../lifecycle';
import { loadProperties, rowsWithIds } from '../query';
import type { Tx } from '../tx';
import { importProblems, refusalText } from './import-checks';

/** When a row last changed, by the storage's own columns (ADR 057). */
const stamp = (ctx: CoreContext, r: Row) => String(r[ctx.storage.columns.changed] ?? r[ctx.storage.columns.created] ?? '');

/** [EXP-06] How many rows of a table in the file are live (ADR 082). */
const live = (table: TableName, rows: unknown) => (Array.isArray(rows) ? rows.filter((r: Row) => isLiveRow(table, r)).length : 0);

/** A file's row as the values to write: without the id and the columns the storage writes itself (ADR 057). */
function importedValues(ctx: CoreContext, r: Row): Row {
  const { managed } = ctx.storage.columns;
  const values: Row = {};
  for (const [k, v] of Object.entries(r)) if (k !== 'id' && !managed.includes(k)) values[k] = v;
  return values;
}

type Mode = 'empty' | 'merge';
type Tally = Pick<ImportResult, 'inserted' | 'updated' | 'skipped'>;

const NOT_AN_EXPORT = 'This isn’t an export from this app (or it’s from a newer version).';

/** The file's text read as JSON; text that isn't JSON is no export ([EXP-08], R-74). */
function parsedFile(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new CoreError(NOT_AN_EXPORT);
  }
}

/** The file, if it is an export this version reads; throws otherwise ([EXP-08]). */
function exportFile(text: string): ExportFile {
  const data = parsedFile(text) as Partial<ExportFile> | null;
  const format = String(data?.format);
  const known = format === EXPORT_FORMAT;
  if (!known || data?.version !== 1 || typeof data.tables !== 'object' || data.tables === null) {
    throw new CoreError(NOT_AN_EXPORT);
  }
  const unknown = Object.keys(data.tables).filter((t) => !(SYNCED_TABLES as readonly string[]).includes(t)).sort(ordinal);
  if (unknown.length) throw unknownTables(unknown); // [EXP-08] nothing is dropped silently (R-173)
  const isRow = (r: unknown) => typeof r === 'object' && r !== null && !Array.isArray(r);
  if (!Object.values(data.tables).every((rows) => Array.isArray(rows) && rows.every(isRow))) throw new CoreError(NOT_AN_EXPORT);
  return data as ExportFile;
}

/** The rows of `table` this account already has with these ids, by id. */
const existingRows = async (ctx: CoreContext, table: TableName, ids: readonly string[]): Promise<Map<string, Row>> =>
  new Map((await rowsWithIds(ctx, table, ids)).map((r) => [String(r.id), r]));

/** Writes one table's rows into `tx` and counts what happened to them. */
async function importTable(tx: Tx, ctx: CoreContext, part: { table: TableName; rows: unknown; mode: Mode; tally: Tally }): Promise<void> {
  const { table, rows, mode, tally } = part;
  if (!Array.isArray(rows)) throw new CoreError(`The export’s ${table} table is malformed.`);
  const existing = await existingRows(ctx, table, rows.map((r: Row) => String(r.id)));
  for (const r of rows as Row[]) {
    const id = String(r.id);
    const stored = existing.get(id);
    // [EXP-05] A row whose creation was undone counts as missing, so merging a file again after
    // undoing its import brings it back (ADR 080 decision 7); its lifecycle is the file's.
    const current = stored && !creationUndone(stored) ? stored : undefined;
    // [EXP-05] A merge keeps the newer row. [EXP-02] An empty account holds only what the app made
    // for itself (built-in views, settings), so the file's rows replace them.
    if (current && mode === 'merge' && stamp(ctx, r) <= stamp(ctx, current)) {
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
  const problems = importProblems(data, await loadProperties(ctx), SYNCED_TABLES);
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
