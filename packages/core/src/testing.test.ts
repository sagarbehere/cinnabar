import { describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { localIsoDate } from './clock';
import { doneCopyId } from './ids';
import { completeTasks } from './operations/tasks';
import {
  createTestCore,
  doneCopyStored,
  fixedClock,
  OTHER_DEVICE,
  readTask,
  repeatStored,
  runOp,
  storedAs,
  storedRows,
  writtenElsewhere,
} from './testing';

// ADR 120: the one way tests write rows, as sync leaves them.

describe('writing rows from elsewhere', () => {
  it('signs a task row with another device, or the device given, and leaves the rest of the row as it was', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, 'task', id, { notes: 'from the phone' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({
      title: 'Plan trip',
      notes: 'from the phone',
      updated_by: OTHER_DEVICE,
    });
    await writtenElsewhere(t, 'task', id, { notes: 'again' }, { device: 'iphone' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ notes: 'again', updated_by: 'iphone' });
    await writtenElsewhere(t, 'task', id, { updated_by: null }); // an unsigned row, as an older version left it
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ updated_by: null });
  });

  it('writes a batch as one mutation, makes a row that isn’t there, and signs only tables that have a signer', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    // One mutation: storage checks it whole before writing any of it (ADR 049), so a bad row stops the good one.
    await expect(
      writtenElsewhere(t, [
        { table: 'task', id, values: { notes: 'n' } },
        { table: 'task', id, values: { colour: 'red' } },
      ]),
    ).rejects.toThrow(/Unknown column/);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ notes: null });
    await writtenElsewhere(t, [
      { table: 'task', id, values: { notes: 'n' } },
      { table: 'task_tag', values: { task_id: id, tag: 'errand', isDeleted: 0 } },
    ]);
    expect(await storedRows(t, 'task_tag', { task_id: id })).toEqual([expect.objectContaining({ tag: 'errand' })]);
    expect(await storedRows(t, 'task_tag', { task_id: id })).toEqual([
      expect.not.objectContaining({ updated_by: expect.anything() }),
    ]);
  });

  it('storedAs makes a live task through core, then leaves it as given', async () => {
    const t = createTestCore();
    const id = await storedAs(t, { status: 'cancelled' }, { title: 'Book dentist' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({
      title: 'Book dentist',
      status: 'cancelled',
      updated_by: OTHER_DEVICE,
    });
  });
});

describe('the frozen clock (R-472)', () => {
  it('its now is on its today in its own zone, in every zone the platform knows (Honolulu and Pago Pago were a day behind)', () => {
    const wrong = Intl.supportedValuesOf('timeZone').filter((zone) => {
      const c = fixedClock(FIXTURE_TODAY, zone);
      return localIsoDate(c.now(), zone) !== c.today();
    });
    expect(wrong).toEqual([]);
    expect(fixedClock().now()).toBe(`${FIXTURE_TODAY}T09:00:00.000Z`); // UTC, as every test without a zone had it
  });
});

describe('a done copy stored as another device’s step leaves it (R-451)', () => {
  it('[DATA-57] [DATA-56] under the id its columns make, done, without a repeat, the series’ own columns kept, readable as a task', async () => {
    const t = createTestCore();
    const series = await t.task({ title: 'Plan the garden', notes: 'seeds first', someday: true });
    const step = await t.task({ title: 'Check the soil', parentId: series });
    const copy = await doneCopyStored(t, series, '2026-09-20');
    expect(copy).toBe(doneCopyId(t.ctx, series, '2026-09-20'));
    expect(await readTask(t, copy)).toMatchObject({
      title: 'Plan the garden',
      notes: 'seeds first',
      status: 'done',
      parent_id: null,
      repeat_of: series,
      repeat_date: '2026-09-20',
      copy_of: null,
      recurrence: null,
    });
    const sub = await doneCopyStored(t, series, '2026-09-20', { sub: step, parent: copy });
    expect(sub).toBe(doneCopyId(t.ctx, series, '2026-09-20', step));
    expect(await readTask(t, sub)).toMatchObject({
      title: 'Check the soil',
      parent_id: copy,
      copy_of: step,
      status: 'done',
    });
    expect((await storedRows(t, 'task', { id: copy }))[0]).toMatchObject({
      updated_by: OTHER_DEVICE,
      completed_at: expect.any(String),
    });
  });

  it('[DATA-57] its columns are the ones the real writer gives a copy of the same series (but its dates, the occurrence’s)', async () => {
    const t = createTestCore();
    const series = await t.task(
      { title: 'Water plants', notes: 'the ferns too', someday: true, do_date: FIXTURE_TODAY },
      { asLeft: true },
    );
    await repeatStored(t, series, 'FREQ=DAILY');
    await runOp(t, completeTasks, { ids: [series] });
    const written = (await storedRows(t, 'task', { id: doneCopyId(t.ctx, series, FIXTURE_TODAY) }))[0]!;
    const stored = (await storedRows(t, 'task', { id: await doneCopyStored(t, series, '2026-09-20') }))[0]!;
    const DIFFER = new Set([
      'id',
      'order_key',
      'created_at',
      'created_by',
      'updated_by',
      'completed_at',
      'repeat_date',
      'do_date',
      'createdAt',
      'updatedAt',
    ]);
    const shape = (row: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(row).filter(([c]) => !DIFFER.has(c)));
    expect(shape(stored)).toEqual(shape(written));
  });
});
