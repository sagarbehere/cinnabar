// One-time data migrations, each recorded in a synced setting so it runs once per account, not
// once per device.
import { compileFilter } from '@cmtodo/filter';
import type { CoreContext } from './context';
import { loadSchema, withTasksView } from './query';
import { getSetting, setSettingTx } from './settings';
import { inTx } from './tasks';
import { BUILTIN_VIEWS, builtinViewId, seedFilter, type DropRule } from './views';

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

