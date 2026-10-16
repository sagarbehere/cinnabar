import { describe, expect, it } from 'vitest';
import { createTestCore, OTHER_DEVICE, storedAs, storedRows, writtenElsewhere } from './testing';

// ADR 120: the one way tests write rows, as sync leaves them.

describe('writing rows from elsewhere', () => {
  it('signs a task row with another device, or the device given, and leaves the rest of the row as it was', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, 'task', id, { notes: 'from the phone' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'Plan trip', notes: 'from the phone', updated_by: OTHER_DEVICE });
    await writtenElsewhere(t, 'task', id, { notes: 'again' }, { device: 'iphone' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ notes: 'again', updated_by: 'iphone' });
    await writtenElsewhere(t, 'task', id, { updated_by: null }); // an unsigned row, as an older version left it
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ updated_by: null });
  });

  it('writes a batch as one mutation, makes a row that isn’t there, and signs only tables that have a signer', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    // One mutation: storage checks it whole before writing any of it (ADR 049), so a bad row stops the good one.
    await expect(writtenElsewhere(t, [{ table: 'task', id, values: { notes: 'n' } }, { table: 'task', id, values: { colour: 'red' } }])).rejects.toThrow(/Unknown column/);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ notes: null });
    await writtenElsewhere(t, [{ table: 'task', id, values: { notes: 'n' } }, { table: 'task_tag', values: { task_id: id, tag: 'errand', isDeleted: 0 } }]);
    expect(await storedRows(t, 'task_tag', { task_id: id })).toEqual([expect.objectContaining({ tag: 'errand' })]);
    expect(await storedRows(t, 'task_tag', { task_id: id })).toEqual([expect.not.objectContaining({ updated_by: expect.anything() })]);
  });

  it('storedAs makes a live task through core, then leaves it as given', async () => {
    const t = createTestCore();
    const id = await storedAs(t, { status: 'cancelled' }, { title: 'Book dentist' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'Book dentist', status: 'cancelled', updated_by: OTHER_DEVICE });
  });
});
