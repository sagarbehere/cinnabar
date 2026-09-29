// One-time data migrations, each recorded in a synced setting so it runs once per account, not
// once per device.
import { compileFilter } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { loadSchema, withTasksView } from './query';
import { getSetting, setSettingTx } from './settings';
import { inTx } from './tasks';
import { BUILTIN_VIEWS, builtinViewId, INBOX_SORT, seedFilter, type DropRule } from './views';

/** The built-in views as they were before ADR 019. */
const BEFORE_INBOX_FLAG: Record<string, { filter: string; drop_rules: DropRule[] }> = {
  inbox: { filter: 'open & no parent & no do & no tags & child_count = 0', drop_rules: [] },
  today: { filter: 'open & do <= today', drop_rules: [] },
  anytime: { filter: 'open & no do & !#someday', drop_rules: [] },
};

/**
 * [DATA-29] Flags the tasks the old Inbox showed, and moves the Inbox, Today and Anytime to their
 * new definitions unless the user edited them. Returns whether it ran.
 */
export async function migrateInboxFlag(ctx: CoreContext): Promise<boolean> {
  const KEY = 'migration.inbox_flag';
  if (await getSetting(ctx, KEY)) return false;
  const schema = await loadSchema(ctx);
  const old = compileFilter(seedFilter({ key: 'inbox', filter: BEFORE_INBOX_FLAG.inbox!.filter }), schema.compile);
  const ids = await ctx.storage.query<{ id: string }>({ sql: `${withTasksView(ctx, schema)} SELECT id FROM tasks_v WHERE ${old.sql}`, params: old.params });
  await inTx(ctx, async (tx) => {
    for (const { id } of ids) await tx.update('task', id, { inbox: 1 });
    for (const [key, before] of Object.entries(BEFORE_INBOX_FLAG)) {
      const id = builtinViewId(ctx, key);
      const [row] = await ctx.storage.query<{ filter: string; drop_rules: string }>({ sql: 'SELECT filter, drop_rules FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
      const seed = BUILTIN_VIEWS.find((s) => s.key === key)!;
      const unedited = row && row.filter === JSON.stringify(seedFilter({ key, filter: before.filter })) && row.drop_rules === JSON.stringify(before.drop_rules);
      if (unedited) await tx.update('view', id, { filter: JSON.stringify(seedFilter(seed)), drop_rules: JSON.stringify(seed.drop_rules) });
    }
    await setSettingTx(tx, ctx, KEY, ctx.clock.now());
  });
  return true;
}

/** The built-in views as ADR 019 defined them. */
const BEFORE_INHERITED: Record<string, { filter: string; drop_rules: DropRule[] }> = {
  inbox: { filter: 'open & inbox', drop_rules: [] },
  anytime: { filter: 'open & no do & !#someday & !inbox', drop_rules: [] },
  someday: { filter: 'open & #someday', drop_rules: [{ field: 'do_date', action: 'clear' }] },
};

/**
 * [DATA-32] ADR 020: `inbox` becomes inherited (no more "no" values, and no "yes" repeated under
 * a parent that is already in the Inbox), `#someday` becomes the `someday` field, and unedited
 * built-in views move to their new filters. Returns whether it ran.
 */
export async function migrateInheritedFields(ctx: CoreContext): Promise<boolean> {
  const KEY = 'migration.inherited_fields';
  if (await getSetting(ctx, KEY)) return false;
  const tasks = await ctx.storage.query<{ id: string; parent_id: string | null; inbox: number | null }>({
    sql: 'SELECT id, parent_id, inbox FROM task WHERE isDeleted IS NOT 1', params: [],
  });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const ancestorInInbox = (t: { parent_id: string | null }) => {
    const seen = new Set<string>();
    for (let p = t.parent_id ? byId.get(t.parent_id) : undefined; p && !seen.has(p.id); p = p.parent_id ? byId.get(p.parent_id) : undefined) {
      seen.add(p.id);
      if (p.inbox === 1) return true;
    }
    return false;
  };
  const someday = await ctx.storage.query<{ id: string; task_id: string }>({
    sql: "SELECT tt.id, tt.task_id FROM task_tag tt JOIN task t ON t.id = tt.task_id WHERE tt.tag = 'someday' AND tt.isDeleted IS NOT 1 AND t.isDeleted IS NOT 1",
    params: [],
  });
  await inTx(ctx, async (tx) => {
    for (const t of tasks) {
      if (t.inbox === 0 || (t.inbox === 1 && ancestorInInbox(t))) await tx.update('task', t.id, { inbox: null });
    }
    for (const tag of someday) {
      await tx.update('task', tag.task_id, { someday: 1 });
      await tx.update('task_tag', tag.id, { isDeleted: 1 });
    }
    for (const [key, before] of Object.entries(BEFORE_INHERITED)) {
      const id = builtinViewId(ctx, key);
      const [row] = await ctx.storage.query<{ filter: string; drop_rules: string }>({ sql: 'SELECT filter, drop_rules FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
      const seed = BUILTIN_VIEWS.find((s) => s.key === key)!;
      const unedited = row && row.filter === JSON.stringify(seedFilter({ key, filter: before.filter })) && row.drop_rules === JSON.stringify(before.drop_rules);
      if (unedited) await tx.update('view', id, { filter: JSON.stringify(seedFilter(seed)), drop_rules: JSON.stringify(seed.drop_rules) });
    }
    await setSettingTx(tx, ctx, KEY, ctx.clock.now());
  });
  return true;
}


/** The Logbook's filter before ADR 024, as stored (`done | cancelled`). */
const LOGBOOK_WITH_CANCELLED = JSON.stringify({ any: [{ field: 'status', op: 'eq', value: 'done' }, { field: 'status', op: 'eq', value: 'cancelled' }] });

/**
 * [DATA-36] ADR 031: there is no built-in This week view. Deletes it if an older account, an import
 * of an older export, or (later) an older device still has it. Cheap, so it runs whenever the app
 * loads or refreshes. Returns whether it deleted it.
 */
export async function removeThisWeekView(ctx: CoreContext): Promise<boolean> {
  const id = builtinViewId(ctx, 'this_week');
  const [row] = await ctx.storage.query<{ id: string }>({ sql: 'SELECT id FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
  if (!row) return false;
  await inTx(ctx, async (tx) => tx.update('view', id, { isDeleted: 1 }));
  return true;
}

/**
 * [DATA-33] ADR 024: a task is open or done. Converts any stored `cancelled` (older data, an import,
 * a device on an older version) to `done`, keeping `completed_at`. Cheap when there are none, so
 * it runs whenever the app loads or refreshes. Returns how many it converted.
 */
export async function convertCancelled(ctx: CoreContext): Promise<number> {
  const rows = await ctx.storage.query<{ id: string }>({ sql: "SELECT id FROM task WHERE status = 'cancelled'", params: [] });
  if (rows.length) await inTx(ctx, async (tx) => { for (const { id } of rows) await tx.update('task', id, { status: 'done' }); });
  return rows.length;
}

/** [DATA-33] Once per account: the Logbook moves to `done` unless the user edited it. Returns whether it ran. */
export async function migrateNoCancelled(ctx: CoreContext): Promise<boolean> {
  const KEY = 'migration.no_cancelled';
  if (await getSetting(ctx, KEY)) return false;
  const id = builtinViewId(ctx, 'logbook');
  const [row] = await ctx.storage.query<{ filter: string }>({ sql: 'SELECT filter FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
  const seed = BUILTIN_VIEWS.find((s) => s.key === 'logbook')!;
  await inTx(ctx, async (tx) => {
    if (row?.filter === LOGBOOK_WITH_CANCELLED) await tx.update('view', id, { filter: JSON.stringify(seedFilter(seed)) });
    await setSettingTx(tx, ctx, KEY, ctx.clock.now());
  });
  return true;
}

/**
 * [DATA-34] Once per account: the Inbox's seeded "created ↓" sort gets "Sort subtasks too" off, so
 * subtasks keep the order they were written in. An edited sort is left alone. Returns whether it ran.
 */
export async function migrateInboxSubtaskOrder(ctx: CoreContext): Promise<boolean> {
  const KEY = 'migration.inbox_subtask_order';
  if (await getSetting(ctx, KEY)) return false;
  const id = builtinViewId(ctx, 'inbox');
  const [row] = await ctx.storage.query<{ sort: string }>({ sql: 'SELECT sort FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
  const seeded = JSON.stringify({ kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }] });
  await inTx(ctx, async (tx) => {
    if (row?.sort === seeded) await tx.update('view', id, { sort: JSON.stringify(INBOX_SORT) });
    await setSettingTx(tx, ctx, KEY, ctx.clock.now());
  });
  return true;
}
