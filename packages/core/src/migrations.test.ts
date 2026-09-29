// [DATA-33] ADR 024: tasks are open or done; stored `cancelled` values are converted.
import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { convertCancelled, migrateInboxSubtaskOrder, migrateNoCancelled, removeThisWeekView } from './migrations';
import { getSetting } from './settings';
import { createTestCore } from './testing';
import { inTx } from './tasks';
import { builtinViewId, createViewTx, ensureBuiltinViews, getView, loadViews } from './views';

const OLD_LOGBOOK = { any: [{ field: 'status', op: 'eq', value: 'done' }, { field: 'status', op: 'eq', value: 'cancelled' }] };

describe('no This week view', () => {
  it('[DATA-36] the built-in This week view is deleted, tasks untouched; running again changes nothing; new accounts never get it', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const id = builtinViewId(t.ctx, 'this_week');
    // An account from before ADR 031 (or an import of an older export) still has the view.
    await t.storage.mutate([{
      type: 'upsert', table: 'view', id,
      values: { name: 'This week', icon: 'week', color: null, filter: '{"all":[]}', layout: 'list', layout_opts: '{}', sort: '{"kind":"manual"}', group_by: null, hierarchy_mode: 'context', chip_props: '[]', drop_rules: '[]', pinned: 1, sidebar_group_id: null, order_key: 'a3', is_builtin: 1, isDeleted: 0 },
    }]);
    const task = await t.task({ title: 'Plan the week', do_date: '2026-09-28' });
    expect((await loadViews(t.ctx)).map((v) => v.name)).toContain('This week');
    expect(await removeThisWeekView(t.ctx)).toBe(true);
    expect((await loadViews(t.ctx)).map((v) => v.name)).not.toContain('This week');
    expect(await removeThisWeekView(t.ctx)).toBe(false);
    const [row] = await t.storage.query<{ title: string }>({ sql: 'SELECT title FROM task WHERE id = ? AND isDeleted IS NOT 1', params: [task] });
    expect(row?.title).toBe('Plan the week');

    // A view of your own named This week (a random id, like every view you make) is never touched,
    // however often the migration runs.
    const schema = await t.schema();
    const week = parseFilter('open & do in this_week', schema.filter);
    if (!week.ok) throw new Error(week.error.message);
    let mine = '';
    await inTx(t.ctx, async (tx) => {
      mine = await createViewTx(tx, t.ctx, schema, { name: 'This week', filter: week.filter, group_by: { by: 'field', field: 'do_date' } });
    });
    expect(mine).not.toBe(id);
    expect(await removeThisWeekView(t.ctx)).toBe(false);
    expect((await loadViews(t.ctx)).find((v) => v.id === mine)?.name).toBe('This week');

    const fresh = createTestCore();
    await ensureBuiltinViews(fresh.ctx);
    expect((await loadViews(fresh.ctx)).map((v) => v.name)).toEqual(['Inbox', 'Today', 'Upcoming', 'Anytime', 'Someday', 'Logbook', 'All tasks']);
  });
});

describe('no cancelled status', () => {
  it('[DATA-33] cancelled tasks become done, keeping when they were closed; running again changes nothing', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Renew gym membership' });
    await t.storage.mutate([{ type: 'update', table: 'task', id, values: { status: 'cancelled', completed_at: '2026-09-20T08:00:00.000Z' } }]);
    expect(await convertCancelled(t.ctx)).toBe(1);
    const [row] = await t.storage.query<{ status: string; completed_at: string }>({ sql: 'SELECT status, completed_at FROM task WHERE id = ?', params: [id] });
    expect(row).toEqual({ status: 'done', completed_at: '2026-09-20T08:00:00.000Z' });
    expect(await convertCancelled(t.ctx)).toBe(0);
  });

  it('[DATA-33] the Logbook moves to "done" once per account, unless it was edited', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const logbook = builtinViewId(t.ctx, 'logbook');
    await t.storage.mutate([{ type: 'update', table: 'view', id: logbook, values: { filter: JSON.stringify(OLD_LOGBOOK) } }]);
    expect(await migrateNoCancelled(t.ctx)).toBe(true);
    const done = parseFilter('done', { properties: [] });
    if (!done.ok) throw new Error();
    expect((await getView(t.ctx, logbook))?.filter).toEqual(done.filter);
    expect(await getSetting(t.ctx, 'migration.no_cancelled')).toBeTruthy();
    expect(await migrateNoCancelled(t.ctx)).toBe(false);

    // An edited Logbook is left alone.
    const u = createTestCore();
    await ensureBuiltinViews(u.ctx);
    const edited = { any: [...OLD_LOGBOOK.any, { field: 'title', op: 'contains', value: 'x' }] };
    await u.storage.mutate([{ type: 'update', table: 'view', id: builtinViewId(u.ctx, 'logbook'), values: { filter: JSON.stringify(edited) } }]);
    await migrateNoCancelled(u.ctx);
    expect((await getView(u.ctx, builtinViewId(u.ctx, 'logbook')))?.filter).toEqual(edited);
  });

  it('[DATA-34] the seeded Inbox sort stops sorting subtasks, once per account; an edited sort is left alone', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const inbox = builtinViewId(t.ctx, 'inbox');
    const seeded = { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }] };
    await t.storage.mutate([{ type: 'update', table: 'view', id: inbox, values: { sort: JSON.stringify(seeded) } }]);
    expect(await migrateInboxSubtaskOrder(t.ctx)).toBe(true);
    expect((await getView(t.ctx, inbox))?.sort).toEqual({ ...seeded, subtasks: false });
    expect(await migrateInboxSubtaskOrder(t.ctx)).toBe(false);

    const u = createTestCore();
    await ensureBuiltinViews(u.ctx);
    const edited = { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] };
    await u.storage.mutate([{ type: 'update', table: 'view', id: builtinViewId(u.ctx, 'inbox'), values: { sort: JSON.stringify(edited) } }]);
    await migrateInboxSubtaskOrder(u.ctx);
    expect((await getView(u.ctx, builtinViewId(u.ctx, 'inbox')))?.sort).toEqual(edited);
  });
});
