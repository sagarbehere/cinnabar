import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { dateGroup, editedGroups, ownGroupOf } from './date-group';
import { updateTasksTx } from './tasks';
import { fixedClock, readTask, testCore, writtenElsewhere, type TestCore } from './testing';
import { inTx } from './tx';

// ADR 200 decision 2: the one writer of a date's group, and the edits that reach it.

const HOME = 'Europe/Stockholm';
const AWAY = 'Asia/Kolkata';
const clock = fixedClock(FIXTURE_TODAY, AWAY);
const ownDue = (date: string, time: string, zone = HOME) => ({
  due_date: date,
  due_time: time,
  due_zone: zone,
  due_at: zonedInstant(date, time, zone),
});

describe('a date’s group as written (ADR 200)', () => {
  it('[DATA-46] dateGroup writes every column of the group: a fixed time with its zone and instant, a floating do time alone', () => {
    expect(dateGroup('due_date', '2026-11-09', '17:00', HOME)).toEqual(ownDue('2026-11-09', '17:00'));
    expect(dateGroup('deadline', '2026-11-09', null, HOME)).toEqual({
      deadline: '2026-11-09',
      deadline_time: null,
      deadline_zone: null,
      deadline_at: null,
    });
    expect(dateGroup('do_date', '2026-11-09', '09:30', HOME)).toEqual({ do_date: '2026-11-09', do_time: '09:30' });
  });

  it('[DATA-47] no date clears the whole group, a time with it', () => {
    expect(dateGroup('due_date', null, '17:00', HOME)).toEqual({
      due_date: null,
      due_time: null,
      due_zone: null,
      due_at: null,
    });
    expect(dateGroup('do_date', null, '09:30', null)).toEqual({ do_date: null, do_time: null });
  });

  it('[DATA-46] a zone this device doesn’t know keeps the time and zone, with no instant until a device that knows it repairs it', () => {
    const unknown = { due_date: '2026-11-09', due_time: '17:00', due_zone: 'Mars/Olympus', due_at: null };
    expect(dateGroup('due_date', '2026-11-09', '17:00', 'Mars/Olympus')).toEqual(unknown);
    // Kept through any number of date-only edits (review F1 of cf0290b): the missing instant is the repair's to fill in.
    const once = editedGroups({ due_date: '2026-11-10' }, unknown, clock);
    expect(editedGroups({ due_date: '2026-11-11' }, once, clock)).toEqual({ ...unknown, due_date: '2026-11-11' });
    // A device that knows the zone, editing the date alone, writes the instant: the repair as a side effect.
    expect(
      editedGroups({ due_date: '2026-11-12' }, { ...ownDue('2026-11-09', '17:00'), due_at: 'junk' }, clock),
    ).toEqual(ownDue('2026-11-12', '17:00'));
  });

  it('[DATA-46] a date alone keeps the time as read and its stored zone; a time typed takes the clock’s zone', () => {
    const own = ownDue('2026-11-09', '17:00');
    expect(editedGroups({ due_date: '2026-11-12' }, own, clock)).toEqual(ownDue('2026-11-12', '17:00', HOME));
    expect(editedGroups({ due_time: '08:00' }, own, clock)).toEqual(ownDue('2026-11-09', '08:00', AWAY));
    expect(editedGroups({ due_date: '2026-11-12', due_time: null }, own, clock)).toEqual(
      dateGroup('due_date', '2026-11-12', null, null),
    );
    // The time kept is the time as read: one whose instant doesn't fit (an older build moved the date alone) is none.
    expect(editedGroups({ due_date: '2026-11-12' }, { ...own, due_date: '2026-11-08' }, clock)).toEqual(
      dateGroup('due_date', '2026-11-12', null, null),
    );
    expect(editedGroups({}, own, clock)).toEqual({});
  });

  it('[DATA-47] a time set where there is no date of the task’s own sets today’s; a cleared date clears the group', () => {
    expect(editedGroups({ do_time: '09:30' }, {}, clock)).toEqual({ do_date: FIXTURE_TODAY, do_time: '09:30' });
    expect(editedGroups({ do_time: '09:30' }, { do_date: '2026-12-01' }, clock)).toEqual({
      do_date: '2026-12-01',
      do_time: '09:30',
    });
    expect(editedGroups({ deadline: null }, { deadline: '2026-12-01', deadline_time: '17:00' }, clock)).toEqual(
      dateGroup('deadline', null, null, null),
    );
  });

  it('[DATA-45] ownGroupOf reads a group as tasks_v does: a time only with its date, a fixed time only when its instant fits', () => {
    expect(ownGroupOf('due_date', ownDue('2026-11-09', '17:00'))).toEqual({
      date: '2026-11-09',
      time: '17:00',
      zone: HOME,
    });
    expect(ownGroupOf('due_date', { ...ownDue('2026-11-09', '17:00'), due_at: null })).toEqual({
      date: '2026-11-09',
      time: null,
      zone: null,
    });
    expect(ownGroupOf('do_date', { do_time: '09:30' })).toEqual({ date: null, time: null, zone: null });
    expect(ownGroupOf('do_date', { do_date: 'soon', do_time: '09:30' })).toEqual({
      date: null,
      time: null,
      zone: null,
    });
  });
});

describe('the task writers through the group writer (ADR 200)', () => {
  const core = () => testCore({ clock: fixedClock(FIXTURE_TODAY, AWAY) });
  const update = (t: TestCore, ids: string[], patch: Parameters<typeof updateTasksTx>[3]) =>
    inTx(t.ctx, (tx) => updateTasksTx(tx, t.ctx, ids, patch, []));
  const id = (t: TestCore, name: string) => t.storage.idFromString(`date-group ${name}`);

  it('[DATA-46] a date changed on several tasks keeps each task’s own time and zone', async () => {
    const t = await core();
    await writtenElsewhere(t, [
      {
        table: 'task',
        id: id(t, 'a'),
        values: { title: 'a', status: 'open', order_key: 'a0', ...ownDue('2026-11-09', '17:00') },
      },
      {
        table: 'task',
        id: id(t, 'b'),
        values: { title: 'b', status: 'open', order_key: 'a1', ...ownDue('2026-11-10', '08:15', 'America/New_York') },
      },
    ]);
    await update(t, [id(t, 'a'), id(t, 'b')], { due_date: '2026-11-20' });
    expect(await readTask(t, id(t, 'a'))).toMatchObject({
      due_date: '2026-11-20',
      due_time: '17:00',
      due_zone: HOME,
      due_at: zonedInstant('2026-11-20', '17:00', HOME),
    });
    expect(await readTask(t, id(t, 'b'))).toMatchObject({
      due_date: '2026-11-20',
      due_time: '08:15',
      due_zone: 'America/New_York',
    });
  });

  it('[DATA-47] [DATA-10] a do time on a new task without a do date gets today’s; in bulk only tasks without a date of their own do', async () => {
    const t = await core();
    const created = await t.task({ title: 'x', do_time: '17:30' });
    expect(await readTask(t, created)).toMatchObject({ do_date: FIXTURE_TODAY, do_time: '17:30' });
    const dated = await t.task({ title: 'dated', do_date: '2026-12-01' });
    const plain = await t.task({ title: 'plain' });
    await update(t, [dated, plain], { do_time: '09:00' });
    expect(await readTask(t, dated)).toMatchObject({ do_date: '2026-12-01', do_time: '09:00' });
    expect(await readTask(t, plain)).toMatchObject({ do_date: FIXTURE_TODAY, do_time: '09:00' });
  });

  it('[DATA-46] a time set on a new task takes the clock’s zone; a cleared date clears its time', async () => {
    const t = await core();
    const created = await t.task({ title: 'x', due_date: '2026-11-09', due_time: '17:00' }, { asLeft: true }); // createTaskTx: the operations take times with unit 2
    expect(await readTask(t, created)).toMatchObject({
      due_time: '17:00',
      due_zone: AWAY,
      due_at: zonedInstant('2026-11-09', '17:00', AWAY),
    });
    await expect(update(t, [created], { deadline_time: '17:60' })).rejects.toThrow(
      'The deadline time needs a time (HH:MM).',
    ); // on update too (R-375)
    await update(t, [created], { due_date: null });
    expect(await readTask(t, created)).toMatchObject({ due_date: null, due_time: null, due_zone: null, due_at: null });
    await expect(t.task({ title: 'y', due_time: '5pm' }, { asLeft: true })).rejects.toThrow(
      'The due time needs a time (HH:MM).',
    ); // R-375: worded by its date, as the do time's
  });
});
