import { describe, expect, it } from 'vitest';
import { zonedInstant } from '../clock';
import { maintenance, repairToast } from '../maintenance';
import { createTestCore, readTask, storedAs, storedRows } from '../testing';

// [DATA-50] ADR 200 decision 6: a fixed time's instant is filled in when missing or unreadable, never corrected.

const HOME = 'Europe/Stockholm';
const group = (date: string, time: string, zone = HOME) => ({
  due_date: date,
  due_time: time,
  due_zone: zone,
  due_at: zonedInstant(date, time, zone),
});

describe('a fixed time without a readable instant', () => {
  it('[DATA-50] is filled in, the group written whole, in id order, signed repair, with no toast; then nothing is left', async () => {
    const t = createTestCore();
    const missing = await storedAs(t, { ...group('2026-11-09', '17:00'), due_at: null }); // as a device that didn't know the zone left it
    const junk = await storedAs(t, {
      ...group('2026-11-09', '17:00'),
      deadline: '2026-11-10',
      deadline_time: '08:00',
      deadline_zone: 'Asia/Kolkata',
      deadline_at: '2026-11-10 02:30',
    });
    const report = await maintenance(t.ctx);
    expect(report.instants).toEqual([missing, junk].sort());
    const [row] = await storedRows(t, 'task', { id: missing });
    expect(row).toMatchObject({ ...group('2026-11-09', '17:00'), updated_by: 'repair' });
    expect(await readTask(t, junk)).toMatchObject({
      deadline_time: '08:00',
      deadline_at: zonedInstant('2026-11-10', '08:00', 'Asia/Kolkata'),
    });
    expect(repairToast(report)).toBeNull();
    expect((await maintenance(t.ctx)).instants).toEqual([]);
  });

  it('[DATA-50] is left alone for a zone this device doesn’t know, a time without its date, or an instant that reads but doesn’t fit', async () => {
    const t = createTestCore();
    await storedAs(t, { due_date: '2026-11-09', due_time: '17:00', due_zone: 'Mars/Olympus', due_at: null });
    await storedAs(t, { due_date: null, due_time: '17:00', due_zone: HOME, due_at: null });
    const moved = await storedAs(t, { ...group('2026-11-09', '17:00'), due_date: '2026-11-08' }); // an older build moved the date alone
    expect((await maintenance(t.ctx)).instants).toEqual([]);
    expect(await readTask(t, moved)).toMatchObject({ due_date: '2026-11-08', due_time: null }); // no time, as decision 6 reads it
  });

  it('[DATA-50] a sound account is left as it is', async () => {
    const t = createTestCore();
    await storedAs(t, group('2026-11-09', '17:00'));
    await t.task({ title: 'untimed', due_date: '2026-11-09' });
    expect((await maintenance(t.ctx)).instants).toEqual([]);
  });
});
