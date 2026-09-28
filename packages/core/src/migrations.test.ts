// [DATA-33] ADR 024: tasks are open or done; stored `cancelled` values are converted.
import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { convertCancelled, migrateInboxSubtaskOrder, migrateNoCancelled } from './migrations';
import { getSetting } from './settings';
import { createTestCore } from './testing';
import { builtinViewId, ensureBuiltinViews, getView } from './views';

const OLD_LOGBOOK = { any: [{ field: 'status', op: 'eq', value: 'done' }, { field: 'status', op: 'eq', value: 'cancelled' }] };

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
