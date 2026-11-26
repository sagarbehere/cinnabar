// What the database holds and what happens to it from outside: another device's change, a storage fault, a stored task.
import type { Page } from '@playwright/test';
import type { StoredTask } from '../../../apps/app/src/dev';
import type { Row, StorageFault, TableName } from '../../../packages/storage/src/adapter';
import { withHooks } from './hooks';
import { isSigned, OTHER_DEVICE, SYNCED_TABLES } from '../../../packages/core/src/tables';

/**
 * [SYNC-03] Simulates a change arriving from another device: a direct write to the database (as
 * the sync layer makes), which refreshes the view while the user may be in the middle of something.
 * By default another device edits the notes of "Book dentist"; `values` and `title` change what and
 * where, `under` (a title) moves the task under that task, and `property` (a key) edits that property's
 * definition instead of a task, `setting` (a key) a synced setting's row (one written before), and `tag` (a tag) the
 * one `task_tag` row that holds it (`values: { isDeleted: 1 }` removes that tag from its task), and `value` (a task's
 * title and a property's key) that task's `task_prop` row for that property. A row of a table with a signer
 * (`updated_by`, only `task`) is signed by another device, `other-device`, unless `values` names `updated_by`
 * (ADR 120). A title names a repeating task, not a done copy of it, which has its title too ([DATA-57]). Resolves once the app has refreshed, through the change signal alone (ADR 057). The one place
 * E2E tests write rows (ADR 049).
 */
export async function syncedChange(
  page: Page,
  o: {
    title?: string;
    property?: string;
    setting?: string;
    tag?: string;
    value?: { title: string; property: string };
    under?: string;
    values?: Row;
  } = {},
) {
  // The tables whose rows carry a signer, core's fact (ADR 120), and the signer another device's change carries.
  const signers = SYNCED_TABLES.filter(isSigned);
  await withHooks(
    page,
    async (h, { title, property, setting, tag, value, under, values, signers, otherDevice }) => {
      const todos = h.__cinnabar;
      const storage = todos.core.storage;
      const [table, column, name]: [TableName, string, string] = value
        ? ['task_prop', 'id', '']
        : tag
          ? ['task_tag', 'tag', tag]
          : setting
            ? ['setting', 'key', setting]
            : property
              ? ['property_def', 'key', property]
              : ['task', 'title', title];
      const [row] = value
        ? await storage.query<{ id: string }>({
            sql: 'SELECT tp.id FROM task_prop tp JOIN task t ON t.id = tp.task_id JOIN property_def p ON p.id = tp.property_id WHERE t.title = ? AND p.key = ?',
            params: [value.title, value.property],
          })
        : await storage.query<{ id: string }>({
            sql: `SELECT id FROM ${table} WHERE ${column} = ?${table === 'task' ? ' ORDER BY repeat_of IS NOT NULL' : ''}`,
            params: [name],
          }); // a title names a series before its done copies ([CMD-61])
      const [parent] =
        under === null
          ? []
          : await storage.query<{ id: string }>({ sql: 'SELECT id FROM task WHERE title = ?', params: [under] });
      const signed = signers.includes(table) ? { updated_by: otherDevice } : {};
      await storage.mutate([
        {
          type: 'update',
          table,
          id: row!.id,
          values: { ...signed, ...(parent ? { parent_id: parent.id } : (values ?? { notes: `synced ${Date.now()}` })) },
        },
      ]);
      await todos.idle(); // the refresh the change signal posted (ADR 057), never one started here
    },
    {
      title: o.title ?? 'Book dentist',
      property: o.property ?? null,
      setting: o.setting ?? null,
      tag: o.tag ?? null,
      value: o.value ?? null,
      under: o.under ?? null,
      values: o.values ?? null,
      signers,
      otherDevice: OTHER_DEVICE,
    },
  );
}

/** [UI-73] Raises a storage fault as the database would report it, or clears it (`null`): the dev hook in `dev.ts`. */
export async function storageFault(page: Page, kind: StorageFault['kind'] | null) {
  await withHooks(page, (h, k) => h.__fault(k), kind);
}

/**
 * A task's own stored fields (do, due, deadline, someday, tags, property values by key), read through
 * core by the app's dev-only `window.__reads` (ADR 049), never through SQL. Null if no live task has
 * that title.
 */
export async function storedTask(page: Page, title: string): Promise<StoredTask | null> {
  return withHooks(page, (h, t) => h.__reads.storedTask(t), title);
}

/**
 * ADR 094: which of these calls (`name(NULL, …)` with `args` arguments) the app's own SQLite (Evolu's
 * build) refuses, with its reason. Each is prepared, never run (`WHERE 0`), so only an unknown function
 * or a wrong number of arguments is refused. Evolu's build leaves out `pragma_function_list`
 * (OMIT_INTROSPECTION_PRAGMAS, @evolu/web 3.5); a refused query only rejects since Evolu 8.22.1 (#734).
 */
export async function sqliteRefusedCalls(
  page: Page,
  calls: readonly { name: string; args: number }[],
): Promise<string[]> {
  return withHooks(
    page,
    async (h, all) => {
      const tried = await Promise.allSettled(
        all.map(({ name, args }) =>
          h.__cinnabar.core.storage.query({
            sql: `SELECT ${name}(${Array(args).fill('NULL').join(', ')}) WHERE 0`,
            params: [],
          }),
        ),
      );
      return tried.flatMap((t, i) =>
        t.status === 'rejected'
          ? [
              `${all[i]!.name} with ${all[i]!.args}: ${String((t.reason as { error?: { message?: string } }).error?.message ?? t.reason)}`,
            ]
          : [],
      );
    },
    calls,
  );
}
