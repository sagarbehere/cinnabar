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
