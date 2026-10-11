import { describe, expect, it, vi } from 'vitest';
import { createTestCore, storedRows } from './testing';
import { reapply, revert, Tx } from './tx';

// The transaction's record of what to undo ([CMD-15], [CMD-16]).

describe('Tx.upsertKnown (ADR 063)', () => {
  it('[CMD-16] records a row the caller already read, with no query of its own: undo puts back its columns and deletes a new row', async () => {
    const t = createTestCore();
    const kept = t.storage.idFromString('tx kept');
    const added = t.storage.idFromString('tx added');
    await t.storage.mutate([{ type: 'upsert', table: 'setting', id: kept, values: { key: 'week_start', value: '1', isDeleted: 0 } }]);
    const [current] = await storedRows(t, 'setting', { id: kept });
    const queries = vi.spyOn(t.storage, 'query');
    const tx = new Tx(t.ctx);
    tx.upsertKnown('setting', kept, { value: '7' }, current);
    tx.upsertKnown('setting', added, { key: 'theme', value: 'dark' }, undefined);
    const set = await tx.commit();
    expect(queries).not.toHaveBeenCalled();
    queries.mockRestore();
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '7' });
    await revert(t.ctx, set);
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '1', isDeleted: 0 });
    expect((await storedRows(t, 'setting', { id: added }))[0]).toMatchObject({ isDeleted: 1 });
  });
});

describe('revert and reapply (ADR 080)', () => {
  it('[CMD-15] undoing a creation writes the whole lifecycle set at the time of the undo, so the task is gone for good', async () => {
    const t = createTestCore();
    const tx = new Tx(t.ctx);
    const id = tx.insert('task', { title: 'Buy milk', status: 'open', order_key: 'a0', created_at: t.ctx.clock.now() });
    const set = await tx.commit();
    const undoneAt = t.ctx.clock.now(); // the test clock moves on every call: the undo's own time comes next
    await revert(t.ctx, set);
    const [row] = await storedRows(t, 'task', { id });
    expect(row).toMatchObject({ isDeleted: 1, deleted_at: expect.any(String), purged_at: row?.deleted_at });
    expect(String(row?.purged_at) > undoneAt).toBe(true); // stamped when undone, not when created
  });

  it('[CMD-17] redoing a creation clears the whole set, so the task is live again and nothing of the undo is left', async () => {
    const t = createTestCore();
    const tx = new Tx(t.ctx);
    const id = tx.insert('task', { title: 'Buy milk', status: 'open', order_key: 'a0', created_at: t.ctx.clock.now() });
    const set = await tx.commit();
    await revert(t.ctx, set);
    await reapply(t.ctx, set);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'Buy milk', isDeleted: 0, deleted_at: null, purged_at: null });
  });

  it('[CMD-17] redo keeps the lifecycle a created row was written with (an import of a task in the Trash)', async () => {
    const t = createTestCore();
    const id = t.storage.idFromString('tx trashed');
    const tx = new Tx(t.ctx);
    tx.upsertKnown('task', id, { title: 'Old', status: 'open', order_key: 'a0', isDeleted: 1, deleted_at: '2026-09-01T10:00:00.000Z', purged_at: null }, undefined);
    const set = await tx.commit();
    await revert(t.ctx, set);
    await reapply(t.ctx, set);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ isDeleted: 1, deleted_at: '2026-09-01T10:00:00.000Z', purged_at: null });
  });

  it('[CMD-15] a created row of a table without a Trash is only marked deleted', async () => {
    const t = createTestCore();
    const tx = new Tx(t.ctx);
    const id = tx.insert('sidebar_group', { name: 'Work', order_key: 'a0' });
    const set = await tx.commit();
    await revert(t.ctx, set);
    expect((await storedRows(t, 'sidebar_group', { id }))[0]).toMatchObject({ isDeleted: 1 });
    await reapply(t.ctx, set);
    expect((await storedRows(t, 'sidebar_group', { id }))[0]).toMatchObject({ name: 'Work', isDeleted: 0 });
  });
});
