// What the database holds and what happens to it from outside: another device's change, a storage fault, a stored task.
import type { Page } from '@playwright/test';
import type { StoredTask } from '../../../apps/app/src/dev';
import { SCHEMA } from '../../../packages/storage/src/schema';

/**
 * [SYNC-03] Simulates a change arriving from another device: a direct write to the database (as
 * the sync layer makes), which refreshes the view while the user may be in the middle of something.
 * By default another device edits the notes of "Book dentist"; `values` and `title` change what and
 * where, `under` (a title) moves the task under that task, and `property` (a key) edits that property's
 * definition instead of a task, `setting` (a key) a synced setting's row (one written before), and `tag` (a tag) the
 * one `task_tag` row that holds it (`values: { isDeleted: 1 }` removes that tag from its task), and `value` (a task's
 * title and a property's key) that task's `task_prop` row for that property. A row of a table with a signer
 * (`updated_by`, only `task`) is signed by another device, `other-device`, unless `values` names `updated_by`
 * (ADR 120). Resolves once the app has refreshed, through the change signal alone (ADR 057). The one place
 * E2E tests write rows (ADR 049).
 */
export async function syncedChange(page: Page, o: { title?: string; property?: string; setting?: string; tag?: string; value?: { title: string; property: string }; under?: string; values?: Record<string, unknown> } = {}) {
  // The tables whose rows carry a signer, from the schema (ADR 120).
  const signers = Object.keys(SCHEMA).filter((table) => 'updated_by' in SCHEMA[table as keyof typeof SCHEMA]);
  await page.evaluate(async ({ title, property, setting, tag, value, under, values, signers }) => {
    type Storage = { query(q: unknown): Promise<{ id: string }[]>; mutate(ops: unknown[]): Promise<void> };
    const todos = (window as unknown as { __cinnabar: { core: { storage: Storage }; idle(): Promise<void> } }).__cinnabar;
    const storage = todos.core.storage;
    const [table, column, name] = value ? ['task_prop', 'id', ''] : tag ? ['task_tag', 'tag', tag] : setting ? ['setting', 'key', setting] : property ? ['property_def', 'key', property] : ['task', 'title', title];
    const [row] = value
      ? await storage.query({ sql: 'SELECT tp.id FROM task_prop tp JOIN task t ON t.id = tp.task_id JOIN property_def p ON p.id = tp.property_id WHERE t.title = ? AND p.key = ?', params: [value.title, value.property] })
      : await storage.query({ sql: `SELECT id FROM ${table} WHERE ${column} = ?`, params: [name] });
    const [parent] = under === null ? [] : await storage.query({ sql: 'SELECT id FROM task WHERE title = ?', params: [under] });
    const signed = signers.includes(table) ? { updated_by: 'other-device' } : {};
    await storage.mutate([{ type: 'update', table, id: row!.id, values: { ...signed, ...(parent ? { parent_id: parent.id } : (values ?? { notes: `synced ${Date.now()}` })) } }]);
    await todos.idle(); // the refresh the change signal posted (ADR 057), never one started here
  }, { title: o.title ?? 'Book dentist', property: o.property ?? null, setting: o.setting ?? null, tag: o.tag ?? null, value: o.value ?? null, under: o.under ?? null, values: o.values ?? null, signers });
}

/** [UI-73] Raises a storage fault as the database would report it, or clears it (`null`): the dev hook in `dev.ts`. */
export async function storageFault(page: Page, kind: 'needs-newer-version' | 'other-version-open' | 'runtime' | 'sync' | null) {
  await page.evaluate((k) => (window as unknown as { __fault: (kind: string | null) => void }).__fault(k), kind);
}

/**
 * A task's own stored fields (do, due, deadline, someday, tags, property values by key), read through
 * core by the app's dev-only `window.__reads` (ADR 049), never through SQL. Null if no live task has
 * that title.
 */
export async function storedTask(page: Page, title: string): Promise<StoredTask | null> {
  return page.evaluate((t) => (window as unknown as { __reads: { storedTask(t: string): Promise<StoredTask | null> } }).__reads.storedTask(t), title);
}

/**
 * ADR 094: the functions the app's own SQLite (Evolu's build) has, with how many arguments each takes
 * (`narg` below 0: any number). Read from `pragma_function_list`, a query that can't fail.
 */
export async function sqliteFunctions(page: Page): Promise<{ name: string; narg: number }[]> {
  return page.evaluate(() => {
    type Storage = { query(q: unknown): Promise<{ name: string; narg: number }[]> };
    const app = (window as unknown as { __cinnabar: { core: { storage: Storage } } }).__cinnabar;
    return app.core.storage.query({ sql: 'SELECT name, narg FROM pragma_function_list', params: [] });
  });
}
