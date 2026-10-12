// Importing an export ([EXP-02], [EXP-03], [EXP-05], [EXP-07], ADR 063, ADR 077): an operation that
// runs inside the caller's transaction, so an import is one undo step.
import { type Row, type TableName } from '@cinnabar/storage/adapter';
import { EXPORT_FORMAT, LEGACY_EXPORT_FORMATS } from '../app-info';
import { CoreError, type CoreContext } from '../context';
import { SYNCED_TABLES, type ExportFile, type ImportResult } from '../export';
import { creationUndone, isLiveRow, revivedCreation, taskIs } from '../lifecycle';
import { loadProperties } from '../query';
import type { Tx } from '../tx';
import { importProblems, refusalText } from './import-checks';

/** When a row last changed, by the storage's own columns (ADR 057). */
const stamp = (ctx: CoreContext, r: Row) => String(r[ctx.storage.columns.changed] ?? r[ctx.storage.columns.created] ?? '');

/** [EXP-06] How many rows of a table in the file are live (ADR 082). */
const live = (table: TableName, rows: unknown) => (Array.isArray(rows) ? rows.filter((r: Row) => isLiveRow(table, r)).length : 0);

/** A file's row as the values to write: without the id and the columns the storage writes itself (ADR 057). */
function importedValues(ctx: CoreContext, table: TableName, r: Row): Row {
  const { managed, created } = ctx.storage.columns;
  const values: Row = {};
  for (const [k, v] of Object.entries(r)) if (k !== 'id' && !managed.includes(k)) values[k] = v;
  // [EXP-02] Keep when the task was made: files from before [DATA-35] have only the storage's own creation time.
  if (table === 'task' && values.created_at == null && r[created] != null) values.created_at = r[created];
  return values;
}

type Mode = 'empty' | 'merge';
type Tally = Pick<ImportResult, 'inserted' | 'updated' | 'skipped'>;

/** The file, if it is an export this version reads; throws otherwise. */
function exportFile(file: unknown): ExportFile {
  const data = file as Partial<ExportFile> | null;
  const format = String(data?.format);
  const known = format === EXPORT_FORMAT || LEGACY_EXPORT_FORMATS.includes(format);
  if (!known || data?.version !== 1 || typeof data.tables !== 'object' || data.tables === null) {
    throw new CoreError('This isn’t an export from this app (or it’s from a newer version).');
  }
  return data as ExportFile;
}

/** The rows of `table` this account already has with these ids, by id (500 ids per query). */
async function existingRows(ctx: CoreContext, table: TableName, ids: readonly string[]): Promise<Map<string, Row>> {
  const existing = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id IN (${chunk.map(() => '?').join(', ')})`, params: chunk });
    for (const r of rows) existing.set(String(r.id), r);
  }
  return existing;
}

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
    const values = importedValues(ctx, table, r);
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
export async function importData(tx: Tx, ctx: CoreContext, input: { file: unknown; mode: Mode }): Promise<ImportResult> {
  const { mode } = input;
  const data = exportFile(input.file);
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
