// JSON export and import of all synced data (docs/spec/data-model.md → Export and import).
import { UnknownColumnError, type MutationOp, type Row, type TableName } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME, EXPORT_FORMAT, LEGACY_EXPORT_FORMATS } from './app-info';
import { CoreError, type CoreContext } from './context';

export const SYNCED_TABLES: readonly TableName[] = ['property_def', 'sidebar_group', 'view', 'setting', 'task', 'task_tag', 'task_prop'];

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  exportedAt: string;
  tables: Partial<Record<TableName, Row[]>>;
}

const LOCAL_COLUMNS = new Set(['ownerId']);

/** [EXP-05] Tasks deleted forever ([DATA-37]) and their tags and values stay out of an export. */
const EXPORTED: Partial<Record<TableName, string>> = {
  task: 'WHERE purged_at IS NULL',
  task_tag: 'WHERE task_id NOT IN (SELECT id FROM task WHERE purged_at IS NOT NULL)',
  task_prop: 'WHERE task_id NOT IN (SELECT id FROM task WHERE purged_at IS NOT NULL)',
};

/**
 * [EXP-01] Every synced table as JSON, including tasks in the Trash but not those deleted forever
 * ([EXP-05]). Reads only the local database, so it works offline ([EXP-04]).
 */
export async function exportData(ctx: CoreContext): Promise<ExportFile> {
  const tables: ExportFile['tables'] = {};
  for (const table of SYNCED_TABLES) {
    const rows = await ctx.storage.query({ sql: `SELECT * FROM ${table} ${EXPORTED[table] ?? ''} ORDER BY id`, params: [] });
    tables[table] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !LOCAL_COLUMNS.has(k))));
  }
  return { format: EXPORT_FORMAT, version: 1, exportedAt: ctx.clock.now(), tables };
}

const stamp = (r: Row) => String(r.updatedAt ?? r.createdAt ?? '');

export interface ImportResult {
  mode: 'empty' | 'merge';
  inserted: number;
  updated: number;
  skipped: number;
  /** [EXP-06] What the file holds that isn't deleted, for the toast. */
  counts: { tasks: number; views: number; properties: number };
}

const live = (rows: unknown) => (Array.isArray(rows) ? rows.filter((r: Row) => r.isDeleted !== 1).length : 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** [EXP-06] The toast after an import, in the user's terms. */
export function importToastText(r: ImportResult): string {
  if (r.mode === 'merge') return `Merged: ${r.inserted} added, ${r.updated} updated, ${r.skipped} already up to date`;
  const parts = [plural(r.counts.tasks, 'task', 'tasks')];
  if (r.counts.views) parts.push(plural(r.counts.views, 'view', 'views'));
  if (r.counts.properties) parts.push(plural(r.counts.properties, 'property', 'properties'));
  const last = parts.pop()!;
  return `Imported ${parts.length ? `${parts.join(', ')} and ${last}` : last}`;
}

/**
 * [EXP-08] Writes the import in one mutation; a file with fields this version doesn't know (from a
 * newer version) is refused whole, with a message that says which and what to do.
 */
async function mutateImport(ctx: CoreContext, ops: MutationOp[]): Promise<void> {
  try {
    await ctx.storage.mutate(ops);
  } catch (e) {
    if (!(e instanceof UnknownColumnError)) throw e;
    throw new CoreError(`This file was exported by a newer version of ${APP_DISPLAY_NAME} (it has fields this version doesn’t know: ${e.columns.join(', ')}). Update the app, then import again.`);
  }
}

/**
 * Imports an export, keeping ids. `empty` requires an account without tasks ([EXP-02]); `merge`
 * inserts missing rows and overwrites an existing row only with a newer one ([EXP-03], [EXP-05]).
 */

export async function importData(ctx: CoreContext, file: unknown, mode: 'empty' | 'merge'): Promise<ImportResult> {
  const data = file as Partial<ExportFile>;
  const format = String(data?.format);
  if ((format !== EXPORT_FORMAT && !LEGACY_EXPORT_FORMATS.includes(format)) || data.version !== 1 || typeof data.tables !== 'object' || data.tables === null) {
    throw new CoreError('This isn’t an export from this app (or it’s from a newer version).');
  }
  if (mode === 'empty') {
    const [row] = await ctx.storage.query<{ n: number }>({ sql: 'SELECT count(*) AS n FROM task', params: [] });
    if ((row?.n ?? 0) > 0) throw new CoreError('This account already has tasks; use merge instead.');
  }
  const ops: MutationOp[] = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  for (const table of SYNCED_TABLES) {
    const rows = data.tables[table] ?? [];
    if (!Array.isArray(rows)) throw new CoreError(`The export’s ${table} table is malformed.`);
    const ids = rows.map((r) => String(r.id));
    const existing = new Map<string, Row>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      if (!chunk.length) continue;
      for (const r of await ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id IN (${chunk.map(() => '?').join(', ')})`, params: chunk })) {
        existing.set(String(r.id), r);
      }
    }
    for (const r of rows) {
      const id = String(r.id);
      const current = existing.get(id);
      // [EXP-05] A merge keeps the newer row. [EXP-02] An empty account holds only what the app made
      // for itself (built-in views, settings), so the file's rows replace them.
      if (current && mode === 'merge' && stamp(r) <= stamp(current)) {
        skipped++;
        continue;
      }
      const values: Row = {};
      for (const [k, v] of Object.entries(r)) if (!['id', 'createdAt', 'updatedAt', 'ownerId'].includes(k)) values[k] = v;
      // [EXP-02] Keep when the task was made: files from before [DATA-35] have only Evolu's createdAt.
      if (table === 'task' && values.created_at == null && r.createdAt != null) values.created_at = r.createdAt;
      ops.push({ type: 'upsert', table, id, values });
      if (current) updated++;
      else inserted++;
    }
  }
  if (ops.length) await mutateImport(ctx, ops);
  const counts = { tasks: live(data.tables.task), views: live(data.tables.view), properties: live(data.tables.property_def) };
  return { mode, inserted, updated, skipped, counts };
}
