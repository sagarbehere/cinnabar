// JSON export of all synced data, and an import's wording (docs/spec/data-model.md → Export and import).
// The import itself is an operation (`operations/import.ts`, ADR 077).
import { UnknownColumnError, type Row, type TableName } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME, EXPORT_FORMAT } from './app-info';
import { CoreError, type CoreContext } from './context';
import { taskIs } from './lifecycle';
import { groupBy } from './group-by';
import { listText, plural } from './plural';
import { SYNCED_TABLES, TASK_ROW_TABLES } from './tables';

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  exportedAt: string;
  tables: Partial<Record<TableName, Row[]>>;
}

/** [EXP-05] Tasks deleted forever ([DATA-37]) and their tags and values stay out of an export. */
const EXPORTED: Partial<Record<TableName, string>> = {
  task: `WHERE NOT (${taskIs('gone')})`,
  ...Object.fromEntries(
    TASK_ROW_TABLES.map((t) => [t, `WHERE task_id NOT IN (SELECT id FROM task WHERE ${taskIs('gone')})`]),
  ), // R-412: every table of a task's rows
};

/** [EXP-01] The export file's name: its format and the day, `cinnabar-export-2026-09-27.json`. */
export const exportFileName = (today: string): string => `${EXPORT_FORMAT}-${today}.json`;

/**
 * [EXP-01] Every synced table as JSON, including tasks in the Trash but not those deleted forever
 * ([EXP-05]). Reads only the local database, so it works offline ([EXP-04]).
 */
export async function exportData(ctx: CoreContext): Promise<ExportFile> {
  const tables: ExportFile['tables'] = {};
  for (const table of SYNCED_TABLES) {
    const rows = await ctx.storage.query({
      sql: `SELECT * FROM ${table} ${EXPORTED[table] ?? ''} ORDER BY id`,
      params: [],
    });
    const local = ctx.storage.columns.localOnly; // ADR 057: the storage names its own columns
    tables[table] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !local.includes(k))));
  }
  return { format: EXPORT_FORMAT, version: 1, exportedAt: ctx.clock.now(), tables };
}

export interface ImportResult {
  mode: 'empty' | 'merge';
  inserted: number;
  updated: number;
  skipped: number;
  /** [EXP-06] What the file holds that isn't deleted, for the toast. */
  counts: { tasks: number; views: number; properties: number };
  /**
   * [EXP-06] [DATA-39] each property the import renamed, as a key would otherwise be shared: the key, the name of
   * the one that kept it and whether that one is the file's, the renamed one's name now, and whether it was the file's
   * or this account's.
   */
  renamed: readonly { key: string; kept: string; keptFromFile: boolean; now: string; fromFile: boolean }[];
}

/** [EXP-06] The toast after an import, in the user's terms. */
export function importToastText(r: ImportResult): string {
  return [importedText(r), ...renamedText(r.renamed)].join('. ');
}

/** [EXP-06] [DATA-39] a sentence for each key the import renamed: "“Priority” was already here: the file’s is now “Priority (2)”." */
function renamedText(renamed: ImportResult['renamed']): string[] {
  return [...groupBy(renamed, (p) => p.key).values()].map((ps) => {
    const { kept, keptFromFile } = ps[0]!;
    const twice = keptFromFile && ps.every((p) => p.fromFile); // the file held the key twice itself
    const whose = (p: (typeof ps)[number]) =>
      !p.fromFile ? 'this account’s' : keptFromFile ? 'the file’s other' : 'the file’s';
    const head = twice ? `The file has “${kept}” more than once` : `“${kept}” was already here`;
    return `${head}: ${listText(ps.map((p) => `${whose(p)} is now “${p.now}”`))}.`;
  });
}

/** [EXP-06] What the import brought in, without the renames. */
function importedText(r: ImportResult): string {
  if (r.mode === 'merge') return `Merged: ${r.inserted} added, ${r.updated} updated, ${r.skipped} already up to date`;
  const parts: string[] = [plural(r.counts.tasks, 'task', 'tasks')];
  if (r.counts.views) parts.push(plural(r.counts.views, 'view', 'views'));
  if (r.counts.properties) parts.push(plural(r.counts.properties, 'property', 'properties'));
  return `Imported ${listText(parts)}`;
}

/**
 * [EXP-08] What an import's failure says: a file with fields this version doesn't know (from a newer
 * version) is refused whole (the storage writes none of it), with a message that says which and what to do.
 */
export function importProblem(e: unknown): unknown {
  if (!(e instanceof UnknownColumnError)) return e;
  return newerVersion('fields', e.columns);
}

/** [EXP-08] A file that isn't an export this version reads: not JSON, another app's format, a later format version, or tables of another shape. */
export const notAnExport = (): CoreError =>
  new CoreError('This isn’t an export from this app (or it’s from a newer version).');

/** [EXP-08] A file with tables this version doesn't know (R-173): refused before anything is checked or written. */
export const unknownTables = (tables: readonly string[]): CoreError => newerVersion('tables', tables);

const newerVersion = (what: 'fields' | 'tables', names: readonly string[]) =>
  new CoreError(
    `This file was exported by a newer version of ${APP_DISPLAY_NAME} (it has ${what} this version doesn’t know: ${names.join(', ')}). Update the app, then import again.`,
  );
