import { describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { completeTasks, deleteTasks } from './operations/tasks';
import { purgeTask } from './operations/trash';
import {
  NOTIFY_WORDS,
  clickOutcome,
  notifyState,
  notifySwitchOn,
  planReminders,
  plannedMornings,
  PLANNED_AT_MOST,
  SCHEDULE_LEAD_MS,
  readClick,
  firstReminderNumber,
  REMINDER_ID_MAX,
  reminderChanges,
  reminderKey,
  reminderTasks,
  upcomingReminders,
  type PlanMoment,
  type Reminder,
  type ReminderOpens,
  type ReminderTask,
} from './reminders';
import type { Mornings, TodayTask } from './morning-summary';
import { DEFAULT_MORNING_TIME, MORNING_TIME_SETTING, morningTime, setSettingTx, settingProblem } from './settings';
import { builtinViewId, settingId } from './ids';
import { createTestCore, fixedClock, repeatStored, writtenElsewhere } from './testing';
import { inTx } from './tx';
import { seedNewAccount } from './views';

const DAY = '2026-11-16'; // a Monday
const ZONE = 'Europe/Stockholm'; // UTC+1 in November
const moment = (o: Partial<PlanMoment> = {}): PlanMoment => ({
  now: `${DAY}T07:00:00.000Z`,
  timeZone: ZONE,
  morning: '09:00',
  format: '24h',
  ...o,
});
const at = (date: string, time: string, zone = ZONE) => zonedInstant(date, time, zone);
const task = (id: string, title: string, dates: ReminderTask['dates']): ReminderTask => ({
  id,
  title,
  dates,
  occurrence: null,
});
const words = (r: Reminder) => [r.at, r.title, r.body];
const ON = { morning: true };
/** No morning planned (the switch off): for what the timed reminders do alone. */
const OFF: Mornings = { kind: 'off' };
/** A task on a morning's Today, its dates as `{ day, time }`. */
const tt = (id: string, title: string, dates: TodayTask['dates'] = {}): TodayTask => ({ id, title, dates });
/** Each day's Today, as `todayMornings` reads it for mornings at `morning`. */
const todays = (byDay: Record<string, TodayTask[]>, morning = '09:00'): Mornings => ({
  kind: 'today',
  mornings: Object.entries(byDay).map(([day, tasks]) => ({ morning: { day, at: at(day, morning) }, tasks })),
});
const due = (day: string, time: string | null = null) => ({ due: { day, time } });

describe('[UI-105] what reminds, and what a reminder says', () => {
  it('[UI-105] a do, due or deadline time reminds at its instant, titled by the task, the kind and time in the body, in the time format', () => {
    const tasks = [
      task('a', 'Water plants', { do: { date: DAY, at: at(DAY, '09:30') } }),
      task('b', 'Send invoice', { due: { date: DAY, at: at(DAY, '14:00') } }),
      task('c', 'File taxes', { deadline: { date: '2026-11-17', at: at('2026-11-17', '17:00') } }),
    ];
    const timed = (m: PlanMoment) => planReminders(tasks, OFF, m).reminders.filter((r) => r.opens.kind === 'task');
    expect(timed(moment()).map(words)).toEqual([
      [at(DAY, '09:30'), 'Water plants', 'Do at 09:30'],
      [at(DAY, '14:00'), 'Send invoice', 'Due at 14:00'],
      [at('2026-11-17', '17:00'), 'File taxes', 'Deadline at 17:00'],
    ]);
    expect(timed(moment({ format: '12h' })).map((r) => r.body)).toEqual([
      'Do at 9:30 am',
      'Due at 2:00 pm',
      'Deadline at 5:00 pm',
    ]);
  });

  it('[UI-105] a task’s times at the same minute make one reminder, kinds in the order do, due, deadline; other tasks at that minute send their own', () => {
    const five = at(DAY, '17:00');
    const tasks = [
      task('a', 'Rent', { deadline: { date: DAY, at: five }, due: { date: DAY, at: five } }),
      task('b', 'All three', {
        do: { date: DAY, at: five },
        due: { date: DAY, at: five },
        deadline: { date: DAY, at: five },
      }),
    ];
    const timed = planReminders(tasks, OFF, moment()).reminders.filter((r) => r.opens.kind === 'task');
    expect(timed.map((r) => [r.title, r.body, r.opens])).toEqual([
      [
        'Rent',
        'Due and deadline at 17:00',
        { kind: 'task', taskId: 'a', kinds: ['due', 'deadline'], occurrence: null },
      ],
      [
        'All three',
        'Do, due and deadline at 17:00',
        { kind: 'task', taskId: 'b', kinds: ['do', 'due', 'deadline'], occurrence: null },
      ],
    ]);
  });

  it('[UI-105] [UI-108] only times after now and within 7 days remind; a task with no title reminds with the body alone', () => {
    const tasks = [
      task('past', 'Earlier', { do: { date: DAY, at: at(DAY, '07:59') } }), // 06:59 UTC, before now
      task('far', 'Too far', { do: { date: '2026-11-23', at: at('2026-11-23', '08:01') } }), // a minute past 7 days
      task('edge', 'Just in', { do: { date: '2026-11-23', at: at('2026-11-23', '08:00') } }), // exactly 7 days
      task('none', '', { do: { date: DAY, at: at(DAY, '10:00') } }),
    ];
    expect(planReminders(tasks, OFF, moment()).reminders.map((r) => [r.title, r.body])).toEqual([
      ['', 'Do at 10:00'],
      ['Just in', 'Do at 08:00'],
    ]);
  });
});

describe('[UI-105] the morning summary', () => {
  const summaries = (mornings: Mornings, m = moment(), tasks: ReminderTask[] = []) =>
    planReminders(tasks, mornings, m).reminders.filter((r) => r.opens.kind !== 'task');

  it('[UI-105] one at the morning time listing that morning’s Today: the first three, timed first by time, then by title, then how many more', () => {
    const today = [
      tt('a', 'Zebra', due(DAY)),
      tt('b', 'Apple', due(DAY)),
      tt('c', 'Pay rent', { deadline: { day: DAY, time: '11:00' } }),
      tt('d', 'Send invoice', due(DAY, '10:00')),
      tt('e', 'Mango', { deadline: { day: DAY, time: null } }),
    ];
    const [first] = summaries(todays({ [DAY]: today }));
    expect(words(first!)).toEqual([
      at(DAY, '09:00'),
      'Today',
      'Send invoice (due), Pay rent (deadline), Apple (due) and 2 more',
    ]);
    expect(first!.opens).toEqual({ kind: 'today', taskId: null }); // ADR 239 decision 3: Today alone
  });

  it('[UI-105] each with its kinds that day, or “overdue” for a date before it, or none; three or fewer all named; an empty Today sends none', () => {
    const next = '2026-11-17';
    const plan = summaries(
      todays({
        [DAY]: [
          tt('a', 'Rent', { due: { day: DAY, time: null }, deadline: { day: DAY, time: null } }),
          tt('b', 'Call mum', { do: { day: DAY, time: null }, due: { day: '2026-11-20', time: null } }),
          tt('c', 'Pay rent', { deadline: { day: '2026-11-14', time: null } }),
        ],
        [next]: [tt('d', 'Notes')], // a Today narrowed to a tag: no date of its own
        '2026-11-18': [],
      }),
    );
    expect(plan.map((r) => [r.at, r.body])).toEqual([
      [at(DAY, '09:00'), 'Call mum (do), Pay rent (overdue) and Rent (due and deadline)'],
      [at(next, '09:00'), 'Notes'],
    ]);
  });

  it('[UI-105] an untitled task is counted, never named; a timed date reminds at its time too', () => {
    const timed = [task('c', 'Call', { due: { date: DAY, at: at(DAY, '15:00') } })];
    const plan = planReminders(timed, todays({ [DAY]: [tt('a', ''), tt('c', 'Call', due(DAY, '15:00'))] }), moment());
    expect(plan.reminders.map((r) => [r.title, r.body])).toEqual([
      ['Today', 'Call (due) and 1 more'],
      ['Call', 'Due at 15:00'],
    ]);
    expect(summaries(todays({ [DAY]: [tt('a', '')] })).map((r) => [r.body, r.opens])).toEqual([
      ['1 task', { kind: 'today', taskId: null }],
    ]);
  });

  it('[UI-105] R-530: the mornings planned, once: today in the device’s zone and the 7 days after, each at the morning time there', () => {
    const late = moment({ now: '2026-11-16T23:30:00.000Z', morning: '07:15' }); // already the 17th in Stockholm
    const mornings = plannedMornings(late);
    expect(mornings).toHaveLength(8);
    expect(mornings[0]).toEqual({ day: '2026-11-17', at: at('2026-11-17', '07:15') });
    expect(mornings.at(-1)).toEqual({ day: '2026-11-24', at: at('2026-11-24', '07:15') });
  });

  it('[UI-105] today’s summary is planned only while its morning time is still ahead', () => {
    const mornings = todays({ [DAY]: [tt('a', 'A')], '2026-11-17': [tt('b', 'B')] });
    expect(summaries(mornings, moment({ now: `${DAY}T08:30:00.000Z` })).map((r) => r.at)).toEqual([
      at('2026-11-17', '09:00'),
    ]); // 09:30 here
    const atTen = todays({ [DAY]: [tt('a', 'A')], '2026-11-17': [tt('b', 'B')] }, '10:00');
    expect(summaries(atTen, moment({ morning: '10:00', now: `${DAY}T08:30:00.000Z` })).map((r) => r.at)).toEqual([
      at(DAY, '10:00'),
      at('2026-11-17', '10:00'),
    ]);
  });

  it('[UI-105] a Today that can’t be read sends, each morning, a notice saying why instead; [UI-106] the switch off, no morning at all', () => {
    const repair = summaries({ kind: 'problem', problem: 'needsRepair' });
    expect(repair).toHaveLength(7);
    expect(repair.map((r) => r.at)).toContain(at('2026-11-17', '09:00'));
    expect(new Set(repair.map((r) => JSON.stringify([r.title, r.body, r.opens])))).toEqual(
      new Set([
        JSON.stringify(['Today', 'Today’s filter needs repair: open Cinnabar to fix it.', { kind: 'todayProblem' }]),
      ]),
    );
    expect(summaries({ kind: 'problem', problem: 'missing' })[0]?.body).toBe(
      'There is no Today view: the morning summary lists it.',
    );
    const off = planReminders([task('a', 'A', { do: { date: DAY, at: at(DAY, '12:00') } })], OFF, moment());
    expect([off.reminders.map((r) => r.title), off.morningOff]).toEqual([['A'], true]);
    expect(planReminders([], todays({}), moment()).morningOff).toBe(false);
  });
});

describe('[UI-108] the planner', () => {
  it('[UI-108] the 7 summaries come first, then the earliest timed reminders, up to 60 in all; full when timed ones are left out', () => {
    const days = Array.from({ length: 8 }, (_, i) => `2026-11-${String(16 + i)}`);
    const mornings = todays(Object.fromEntries(days.map((d, i) => [d, [tt(`d${i}`, `Due ${d}`, due(d))]])));
    const timed = Array.from({ length: 60 }, (_, i) =>
      task(`t${String(i).padStart(2, '0')}`, `T${i}`, {
        do: { date: '2026-11-17', at: at('2026-11-17', `10:${String(i).padStart(2, '0')}`) },
      }),
    );
    const plan = planReminders(timed, mornings, moment());
    expect(plan.reminders).toHaveLength(PLANNED_AT_MOST);
    expect(plan.reminders.filter((r) => r.opens.kind === 'today')).toHaveLength(7);
    expect(plan.reminders.filter((r) => r.opens.kind === 'task').map((r) => r.title)).toEqual(
      timed.slice(0, 53).map((t) => t.title),
    );
    expect(plan.full).toBe(true);
    expect(planReminders(timed.slice(0, 53), mornings, moment()).full).toBe(false);
  });

  it('[UI-108] the reminders are in time order, and the same tasks at the same moment plan the same reminders on any device', () => {
    const tasks = [
      task('b', 'B', { do: { date: DAY, at: at(DAY, '12:00') } }),
      task('a', 'A', { do: { date: DAY, at: at(DAY, '12:00') } }),
    ];
    const mornings = todays({ [DAY]: [tt('c', 'C', due(DAY))] });
    const plan = planReminders(tasks, mornings, moment());
    expect(plan.reminders.map((r) => r.title)).toEqual(['Today', 'A', 'B']);
    expect(planReminders([...tasks].reverse(), mornings, moment())).toEqual(plan);
  });
});

describe('[UI-108] [DATA-49] a change of the clocks within the 7 days', () => {
  it('[UI-108] [DATA-49] across the end of summer time, the summary and a floating do time keep their time of day; a fixed time keeps its instant', () => {
    // Stockholm leaves summer time at 03:00 on Sunday 25 October 2026: 09:00 is 07:00 UTC before, 08:00 UTC after.
    const m = moment({ now: '2026-10-23T05:00:00.000Z' });
    const plants = task('b', 'Plants', { do: { date: '2026-10-26', at: at('2026-10-26', '09:30') } });
    const call = task('c', 'Call', { due: { date: '2026-10-26', at: '2026-10-26T08:30:00.000Z' } });
    const mornings = todays({
      '2026-10-26': [tt('a', 'Rent', due('2026-10-26')), tt('c', 'Call', due('2026-10-26', '09:30'))],
    });
    const plan = planReminders([plants, call], mornings, m).reminders;
    expect(plan.map((r) => [r.at, r.title, r.body])).toEqual([
      ['2026-10-26T08:00:00.000Z', 'Today', 'Call (due) and Rent (due)'],
      ['2026-10-26T08:30:00.000Z', 'Plants', 'Do at 09:30'],
      ['2026-10-26T08:30:00.000Z', 'Call', 'Due at 09:30'],
    ]);
  });
});

describe('[UI-105] [UI-108] the tasks that may remind, as stored', () => {
  const clock = fixedClock(DAY, ZONE); // now 09:00 here (R-472)
  const t0 = () => createTestCore({ clock });

  it('[UI-105] open tasks with times of their own (review F6 of ea1e4c4: an untimed date reminds only in the summary); not done ones, ones in the Trash or in Someday (inherited too), nor a date a subtask inherits', async () => {
    const t = t0();
    const s = await t.schema();
    const make = (input: Parameters<typeof t.task>[0]) => t.task(input);
    const open = await make({ title: 'Open', due_date: DAY, due_time: '18:00' });
    const done = await make({ title: 'Done', due_date: DAY, due_time: '18:00' });
    const trashed = await make({ title: 'Trashed', due_date: DAY, due_time: '18:00' });
    await make({ title: 'Someday', due_date: DAY, due_time: '18:00', someday: true });
    const parked = await make({ title: 'Parked', someday: true });
    await make({ title: 'Under someday', due_date: DAY, due_time: '18:00', parentId: parked });
    const parent = await make({ title: 'Parent', due_date: '2026-11-17', due_time: '18:00' });
    await make({ title: 'Inherits', parentId: parent });
    await make({ title: 'Far', due_date: '2026-12-20', due_time: '18:00' });
    await make({ title: 'Untimed', due_date: DAY });
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [done] })));
    await inTx(t.ctx, async (tx) => void (await deleteTasks(tx, t.ctx, s, { ids: [trashed] })));
    expect((await reminderTasks(t.ctx, s)).map((r) => r.title).sort()).toEqual(['Open', 'Parent']);
    expect((await reminderTasks(t.ctx, s)).find((r) => r.id === open)?.dates).toEqual({
      due: { date: DAY, at: at(DAY, '18:00') },
    });
  });

  it('[UI-105] a floating do time becomes an instant in the device’s zone; a fixed time keeps its instant; one that doesn’t read is a date alone', async () => {
    const t = t0();
    const s = await t.schema();
    const id = await t.task({ title: 'Timed', do_date: DAY, do_time: '17:30', due_date: DAY, due_time: '18:00' });
    const other = await t.task({ title: 'Broken', due_date: DAY });
    await writtenElsewhere(t, 'task', other, { due_time: '18:00', due_zone: ZONE, due_at: 'not an instant' });
    const read = new Map((await reminderTasks(t.ctx, s)).map((r) => [r.id, r.dates]));
    expect(read.get(id)).toEqual({ do: { date: DAY, at: at(DAY, '17:30') }, due: { date: DAY, at: at(DAY, '18:00') } });
    expect(read.get(other)).toEqual({ due: { date: DAY, at: null } });
  });

  it('[UI-105] a recurring task reminds for its current occurrence: completed, its next date’s time, not the one done', async () => {
    const t = t0();
    const s = await t.schema();
    const id = await t.task({ title: 'Standup', do_date: DAY, do_time: '17:00' });
    await repeatStored(t, id, 'FREQ=DAILY');
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [id] })));
    const plan = await upcomingReminders(t.ctx, await t.schema(), ON);
    expect(plan.reminders.filter((r) => r.opens.taskId === id).map((r) => r.at)[0]).toBe(at('2026-11-17', '17:00'));
  });

  it('[UI-106] [UI-108] the plan reads the synced morning time (09:00 when never set or not a time) and time format', async () => {
    const t = t0();
    await seedNewAccount(t.ctx);
    await t.task({ title: 'Rent', due_date: '2026-11-17' });
    expect(await morningTime(t.ctx)).toBe(DEFAULT_MORNING_TIME);
    const first = async () => (await upcomingReminders(t.ctx, await t.schema(), ON)).reminders[0]?.at;
    expect(await first()).toBe(at('2026-11-17', '09:00'));
    await inTx(t.ctx, (tx) => setSettingTx(tx, t.ctx, MORNING_TIME_SETTING, '07:15'));
    expect(await first()).toBe(at('2026-11-17', '07:15'));
    expect(settingProblem(MORNING_TIME_SETTING, '7:15')).toBe('The morning summary’s time is a time of day, HH:MM.');
    await writtenElsewhere(t, 'setting', settingId(t.ctx, MORNING_TIME_SETTING), {
      key: MORNING_TIME_SETTING,
      value: '"25:00"',
    });
    expect(await morningTime(t.ctx)).toBe(DEFAULT_MORNING_TIME);
  });
});

describe('[UI-108] the scheduler’s changes', () => {
  const r = (title: string, time = '12:00'): Reminder => ({
    at: at(DAY, time),
    title,
    body: `Do at ${time}`,
    opens: { kind: 'task', taskId: title, kinds: ['do'], occurrence: null },
  });
  const plan = (reminders: Reminder[], now = moment().now) => ({ reminders, now });

  it('[UI-108] what the OS holds and is still planned is left; what isn’t is withdrawn; what is new takes the next numbers, past those the OS holds', () => {
    const [a, b, c] = [r('a'), r('b'), r('c')];
    const held = [
      { id: 1, key: reminderKey(a) },
      { id: 2, key: reminderKey(b) },
      { id: 5, key: reminderKey(b) },
    ];
    expect(reminderChanges(held, plan([a, c, r('d')]), 4)).toEqual({
      cancel: [2, 5],
      schedule: [
        { id: 4, key: reminderKey(c), reminder: c },
        { id: 6, key: reminderKey(r('d')), reminder: r('d') },
      ],
      next: 7,
    });
  });

  it('[UI-108] a number is never handed out twice, though the reminder that had it fired (the OS would replace the one it shows); after the highest the OS takes, from 1 again, past any it holds', () => {
    const [a, b] = [r('a'), r('b')];
    // 1 fired and left the OS's list; the next is 2, never 1 again
    expect(reminderChanges([], plan([b]), 2)).toEqual({
      cancel: [],
      schedule: [{ id: 2, key: reminderKey(b), reminder: b }],
      next: 3,
    });
    const held = [{ id: 1, key: reminderKey(a) }];
    expect(reminderChanges(held, plan([a, b]), REMINDER_ID_MAX)).toEqual({
      cancel: [],
      schedule: [{ id: REMINDER_ID_MAX, key: reminderKey(b), reminder: b }],
      next: 1,
    });
    expect(reminderChanges(held, plan([a, b]), 1).schedule.map((s) => s.id)).toEqual([2]); // 1 is held: past it
    expect([
      firstReminderNumber({}),
      firstReminderNumber({ 3: 'k', 7: 'k' }),
      firstReminderNumber({ [REMINDER_ID_MAX]: 'k' }),
    ]).toEqual([1, 8, 1]);
  });

  it('[UI-108] a reminder whose time, words or task changed is replaced; the same plan again changes nothing', () => {
    const a = r('a');
    const held = [{ id: 1, key: reminderKey(a) }];
    expect(reminderChanges(held, plan([a]), 2)).toEqual({ cancel: [], schedule: [], next: 2 });
    expect(reminderChanges(held, plan([r('a', '12:30')]), 2).cancel).toEqual([1]);
    expect(reminderChanges(held, plan([{ ...a, title: 'renamed' }]), 2)).toMatchObject({
      cancel: [1],
      schedule: [{ id: 2 }],
    }); // a new number, as for any new one
  });

  it('[UI-108] a new reminder within SCHEDULE_LEAD_MS of the plan’s now isn’t handed over, as the OS would refuse it as past; one the OS holds there stays till it fires (R-462, review F1 of 5123375)', () => {
    const now = at(DAY, '11:59');
    const soon = { ...r('soon'), at: new Date(Date.parse(now) + SCHEDULE_LEAD_MS).toISOString() }; // arch-exception(clock-new-date): an instant worked out from a fixed now
    const held = { ...r('held'), at: soon.at };
    expect(
      planReminders([task('s', 'soon', { do: { date: DAY, at: soon.at } })], OFF, moment({ now })).reminders.map(
        (x) => x.title,
      ),
    ).toEqual(['soon']); // still planned
    expect(reminderChanges([{ id: 1, key: reminderKey(held) }], plan([held, soon, r('later')], now), 2)).toEqual({
      cancel: [],
      schedule: [{ id: 2, key: reminderKey(r('later')), reminder: r('later') }],
      next: 3,
    });
  });
});

describe('[UI-110] a click', () => {
  const clock = fixedClock(DAY, ZONE);
  const open = (taskId: string, occurrence: string | null = null): ReminderOpens => ({
    kind: 'task',
    taskId,
    kinds: ['do'],
    occurrence,
  });

  it('[UI-110] what a click’s data opens, as the plan wrote it; data that doesn’t read as that opens nothing', () => {
    const opens = open('t1', DAY);
    expect(readClick({ opens: JSON.stringify(opens) })).toEqual(opens);
    expect(readClick({ opens: JSON.stringify({ kind: 'today', taskId: null }) })).toEqual({
      kind: 'today',
      taskId: null,
    });
    expect(readClick({ opens: JSON.stringify({ kind: 'todayProblem' }) })).toEqual({ kind: 'todayProblem' });
    for (const bad of [
      {},
      { opens: 'not json' },
      { opens: '{"kind":"task","taskId":"t","kinds":["soon"],"occurrence":null}' },
      { opens: '{"kind":"task","taskId":"t","kinds":["do"],"occurrence":"tomorrow"}' },
      { opens: '7' },
    ]) {
      expect(readClick(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('[UI-110] a reminder’s task is selected; one in the Trash, gone or done since, says so instead, a task not live in a link’s words', async () => {
    const t = createTestCore({ clock });
    const s = await t.schema();
    const [kept, trashed, done] = [
      await t.task({ title: 'Kept' }),
      await t.task({ title: 'Trashed' }),
      await t.task({ title: 'Done' }),
    ];
    await inTx(t.ctx, async (tx) => void (await deleteTasks(tx, t.ctx, s, { ids: [trashed] })));
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [done] })));
    expect(await clickOutcome(t.ctx, s, open(kept))).toEqual({
      today: false,
      edit: false,
      select: kept,
      say: null,
      kind: 'task-list',
    });
    expect(await clickOutcome(t.ctx, s, open(trashed))).toEqual({
      today: false,
      edit: false,
      select: null,
      say: 'That task is in the Trash',
      kind: 'trash',
    });
    await inTx(t.ctx, async (tx) => void (await purgeTask(tx, t.ctx, { id: trashed })));
    for (const gone of ['not-synced-here-yet000', trashed])
      // never here; deleted for good
      expect(await clickOutcome(t.ctx, await t.schema(), open(gone)), gone).toEqual({
        today: false,
        edit: false,
        select: null,
        say: 'That task isn’t on this device: deleted for good, or not synced here yet',
        kind: 'gone',
      });
    expect(await clickOutcome(t.ctx, s, open(done))).toEqual({
      today: false,
      edit: false,
      select: null,
      say: 'That task is done',
      kind: 'done',
    });
  });

  it('[UI-110] an occurrence completed since (here or elsewhere): the task selected, and its next date said', async () => {
    const t = createTestCore({ clock });
    const id = await t.task({ title: 'Standup', do_date: DAY, do_time: '17:00' });
    await repeatStored(t, id, 'FREQ=DAILY');
    const [planned] = (await upcomingReminders(t.ctx, await t.schema(), ON)).reminders.filter(
      (r) => r.opens.kind === 'task',
    );
    expect(planned!.opens).toEqual(open(id, DAY));
    expect(await clickOutcome(t.ctx, await t.schema(), planned!.opens)).toEqual({
      today: false,
      edit: false,
      select: id,
      say: null,
      kind: 'task-list',
    }); // not yet completed
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids: [id] })));
    expect(await clickOutcome(t.ctx, await t.schema(), planned!.opens)).toEqual({
      today: false,
      edit: false,
      select: id,
      say: 'Already completed · next Tue 17 Nov',
      kind: 'occurrence-done',
    });
  });

  it('[UI-110] [UI-122] [UI-105] a reminder (ADR 260) is planned as a task is; clicked after it was dismissed, it says so', async () => {
    const t = createTestCore({ clock });
    const id = await t.task({ title: 'Standup', do_date: DAY, do_time: '17:00', kind: 'reminder' });
    await repeatStored(t, id, 'FREQ=DAILY');
    const [planned] = (await upcomingReminders(t.ctx, await t.schema(), ON)).reminders.filter(
      (r) => r.opens.kind === 'task',
    );
    expect(planned!.opens).toEqual(open(id, DAY)); // regression guard: decision 4, notifications unchanged
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids: [id] })));
    expect((await clickOutcome(t.ctx, await t.schema(), planned!.opens)).say).toBe(
      'Already dismissed · next Tue 17 Nov',
    );
    const once = await t.task({ title: 'Dentist', do_date: DAY, do_time: '16:00', kind: 'reminder' });
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids: [once] })));
    expect((await clickOutcome(t.ctx, await t.schema(), open(once))).say).toBe('That reminder is dismissed');
  });

  it('[UI-110] a reminder’s task opens in Today when Today lists it; else over the open view; with no Today (not yet synced here), over the open view too', async () => {
    const t = createTestCore({ clock });
    const listed = await t.task({ title: 'Do today', do_date: DAY, do_time: '17:00' });
    expect((await clickOutcome(t.ctx, await t.schema(), open(listed))).today).toBe(false); // no views in this account yet
    await seedNewAccount(t.ctx);
    const s = await t.schema();
    const later = await t.task({ title: 'Next week', do_date: '2026-11-23', do_time: '09:00' });
    expect(await clickOutcome(t.ctx, s, open(listed))).toEqual({
      today: true,
      edit: false,
      select: listed,
      say: null,
      kind: 'task-today',
    });
    expect(await clickOutcome(t.ctx, s, open(later))).toEqual({
      today: false,
      edit: false,
      select: later,
      say: null,
      kind: 'task-list',
    });
  });

  it('[UI-110] [VIEW-18] a reminder’s task opens in Today when Today’s grouping alone is gone, as Today still lists it', async () => {
    const t = createTestCore({ clock });
    await seedNewAccount(t.ctx);
    const listed = await t.task({ title: 'Do today', do_date: DAY, do_time: '17:00' });
    const group_by = JSON.stringify({ by: 'field', field: 'gone_property' });
    await writtenElsewhere(t, 'view', builtinViewId(t.ctx, 'today'), { group_by });
    expect((await clickOutcome(t.ctx, await t.schema(), open(listed))).kind).toBe('task-today');
  });

  it('[UI-110] ADR 239 decision 3: the morning summary opens Today with nothing selected, its first named task open, gone or none', async () => {
    const t = createTestCore({ clock });
    const s = await t.schema();
    const id = await t.task({ title: 'Rent', due_date: DAY });
    expect(await clickOutcome(t.ctx, s, { kind: 'today', taskId: id })).toEqual({
      today: true,
      edit: false,
      select: null,
      say: null,
      kind: 'today',
    });
    await inTx(t.ctx, async (tx) => void (await deleteTasks(tx, t.ctx, s, { ids: [id] })));
    expect(await clickOutcome(t.ctx, s, { kind: 'today', taskId: id })).toEqual({
      today: true,
      edit: false,
      select: null,
      say: null,
      kind: 'today',
    });
    expect(await clickOutcome(t.ctx, s, { kind: 'today', taskId: null })).toEqual({
      today: true,
      edit: false,
      select: null,
      say: null,
      kind: 'today',
    });
  });

  it('[UI-106] notifications on only when kept on and allowed; refused whatever the switch; kept on with no answer from the OS reads off (R-456, D148)', () => {
    expect([
      notifyState(true, 'granted'),
      notifyState(false, 'granted'),
      notifyState(true, 'denied'),
      notifyState(false, 'denied'),
      notifyState(true, 'prompt'),
      notifyState(true, null),
    ]).toEqual(['on', 'off', 'refused', 'refused', 'off', 'off']);
    // the owner, 2026-11-18: the switch shows the choice kept, while the OS refuses too and before its answer is read; when the OS says it has none, off (D148)
    expect([
      notifySwitchOn(true, 'granted'),
      notifySwitchOn(true, 'denied'),
      notifySwitchOn(true, null),
      notifySwitchOn(true, 'prompt'),
      notifySwitchOn(false, 'granted'),
      notifySwitchOn(false, 'denied'),
    ]).toEqual([true, true, true, false, false, false]);
  });
});

describe('[UI-107] the web version’s words (OQ-29)', () => {
  it('[UI-107] say an installed web app is still the web version, and name no platform, so a new native app changes nothing', () => {
    expect(NOTIFY_WORDS.browser).toMatch(/web version/);
    expect(NOTIFY_WORDS.browser).toMatch(/installed or added to your Home Screen/);
    expect(NOTIFY_WORDS.browser).not.toMatch(/\b(?:Mac|macOS|iPhone|iPad|iOS|Windows|Linux|Android)\b/);
  });
});
