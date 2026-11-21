import { beforeEach, describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { zonedInstant } from '../clock';
import { commandContext, createTestCore, readTask, writtenElsewhere, type TestCore } from '../testing';
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { CommandContext } from './registry';

// [CMD-21] The set-date commands with a time typed in the picker (ADR 200 decisions 2 and 9): a time sent sets it in the
// clock's zone; a date sent alone keeps the task's own time and the zone it was set in (Q-N).

let t: TestCore;
let ctx: CommandContext;
const registry = createDefaultRegistry();
beforeEach(() => {
  t = createTestCore();
  ({ ctx } = commandContext(t));
});
const run = async <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) =>
  registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));

describe('a date picked with a time (ADR 200)', () => {
  it('[CMD-21] a time sent sets the date’s time in the clock’s zone; the do time floats', async () => {
    const id = await t.task({ title: 'Pay rent' });
    await run('task.setDueDate', { date: '2026-10-02', time: '17:00' }, { selection: [id] });
    await run('task.setDoDate', { date: '2026-10-01', time: '09:30' }, { selection: [id] });
    expect(await readTask(t, id)).toMatchObject({
      due_date: '2026-10-02',
      due_time: '17:00',
      due_zone: 'UTC',
      due_at: '2026-10-02T17:00:00.000Z',
      do_date: '2026-10-01',
      do_time: '09:30',
    });
  });

  it('[CMD-21] [DATA-46] a date sent alone keeps the task’s own time and the zone it was set in (Q-N); a clear clears the group', async () => {
    const id = t.storage.idFromString('date-times travelled');
    const set = {
      due_date: '2026-10-02',
      due_time: '08:00',
      due_zone: 'Asia/Kolkata',
      due_at: zonedInstant('2026-10-02', '08:00', 'Asia/Kolkata'),
    };
    await writtenElsewhere(t, 'task', id, {
      title: 'Call home',
      status: 'open',
      order_key: 'a0',
      parent_id: null,
      isDeleted: 0,
      ...set,
    });
    await run('task.setDueDate', { date: '2026-10-05' }, { selection: [id] });
    expect(await readTask(t, id)).toMatchObject({
      due_date: '2026-10-05',
      due_time: '08:00',
      due_zone: 'Asia/Kolkata',
      due_at: zonedInstant('2026-10-05', '08:00', 'Asia/Kolkata'),
    });
    await run('task.setDueDate', { date: null }, { selection: [id] });
    expect(await readTask(t, id)).toMatchObject({ due_date: null, due_time: null, due_zone: null, due_at: null });
  });

  it('[CMD-21] [DATA-47] a time sent alone keeps each task’s date, and a task without one gets today’s (R-382)', async () => {
    const dated = await t.task({ title: 'Pay rent', due_date: '2026-10-02' });
    const undated = await t.task({ title: 'Call home' });
    await run('task.setDueDate', { time: '17:00' }, { selection: [dated, undated] });
    expect(await readTask(t, dated)).toMatchObject({ due_date: '2026-10-02', due_time: '17:00' });
    expect(await readTask(t, undated)).toMatchObject({ due_date: FIXTURE_TODAY, due_time: '17:00' });
  });

  it('[CMD-57] [DATA-47] no time sent alone clears each task’s time and keeps its date; a task without a date stays without', async () => {
    const timed = await t.task({ title: 'Standup' });
    const undated = await t.task({ title: 'Call home' });
    await run('task.setDueDate', { date: '2026-10-02', time: '09:30' }, { selection: [timed] });
    await run('task.setDoDate', { date: '2026-10-01', time: '08:00' }, { selection: [timed] });
    await run('task.setDueDate', { time: null }, { selection: [timed, undated] });
    await run('task.setDoDate', { time: null }, { selection: [timed] });
    expect(await readTask(t, timed)).toMatchObject({
      due_date: '2026-10-02',
      due_time: null,
      due_zone: null,
      due_at: null,
      do_date: '2026-10-01',
      do_time: null,
    });
    expect(await readTask(t, undated)).toMatchObject({ due_date: null, due_time: null });
  });
});
