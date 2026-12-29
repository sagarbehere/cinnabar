// [TREE-06] [VIEW-18] [CMD-29] ADR 266: a drop into a date group sets that day, and a task made in one takes it, as a
// choice property's group does its option (ADR 212); where dates differ: the day shown, time and zone, the Inbox.
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, formatDayDate, type IsoDate } from '@cinnabar/filter';
import {
  byPriorityView,
  commandContext,
  createTestCore,
  fixedClock,
  liveTasks,
  optionId,
  addMockProperties,
  type TestCore,
} from './testing';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext, CommandEvent } from './commands/registry';
import { createView } from './operations/views';
import { updateProperty } from './operations/properties';
import { getView, type View } from './views';
import { getTask, type Schema } from './query';
import { inTx } from './tx';
import { groupDropOf, intoGroup, withGroupDay, writeGroupValue } from './group-drop';
import { newTaskInputAt, previewNewTaskGroup, previewNewTaskRepeat } from './typed-tasks';
import type { QuickValues } from './quick-entry';

const registry = createDefaultRegistry();
let t: TestCore;
let s: Schema;
let today: IsoDate;
const day = (n: number): IsoDate => addDays(today, n);
const words = (d: IsoDate) => formatDayDate(d, today);

/** A view grouped and sorted by `field`, as Upcoming is by do date. */
async function groupedBy(field: 'do_date' | 'due_date', o: { byHand?: boolean } = {}): Promise<View> {
  let id = '';
  await inTx(t.ctx, async (tx) => {
    id = await createView(tx, t.ctx, s, {
      pinned: true,
      name: `By ${field}`,
      filter: { all: [] },
      ...(o.byHand ? {} : { sort: { kind: 'fields', fields: [{ field, dir: 'asc' }] } }),
      group_by: { by: 'field', field },
    });
  });
  return getView(t.ctx, id);
}

async function run(id: string, args: unknown, over: Partial<CommandContext>) {
  const { ctx } = commandContext(t, over);
  const events: readonly CommandEvent[] = await registry.run(id as never, ctx, args as never);
  return { ctx, step: ctx.undo.nextUndo, events };
}

const read = async (id: string) => (await getTask(t.ctx, await t.schema(), id))!;

beforeEach(async () => {
  t = createTestCore();
  s = await t.schema();
  today = t.ctx.clock.today();
});

describe('a drop into a date group (ADR 266)', () => {
  it('[TREE-06] [VIEW-18] on another day’s heading a task takes that day, its time kept; one step, its toast the day; Undo puts it back', async () => {
    const upcoming = await groupedBy('do_date');
    const a = await t.task({ title: 'Send invoice', do_date: day(3), do_time: '10:00', inbox: false });
    const r = await run('task.dropOnGroup', { taskIds: [a], group: day(2) }, { view: upcoming });
    expect([(await read(a)).do_date, (await read(a)).do_time]).toEqual([day(2), '10:00']);
    expect(r.step).toBe(`Do date → ${words(day(2))}`);
    await r.ctx.undo.undo(t.ctx);
    expect((await read(a)).do_date).toBe(day(3));
    const again = await run('task.dropOnGroup', { taskIds: [a], group: day(3) }, { view: upcoming });
    expect(again.step).toBeUndefined();
    expect(again.events).toContainEqual({
      type: 'unchanged',
      message: `Already in ${words(day(3))}: nothing changed.`,
    });
  });

  it('[TREE-06] sorted by hand, a drop between another day’s rows sets the day and places the task there', async () => {
    const byHand = await groupedBy('do_date', { byHand: true });
    const b = await t.task({ title: 'B', do_date: day(1), inbox: false });
    const a = await t.task({ title: 'A', do_date: day(2), inbox: false });
    const r = await run(
      'task.dropOnTask',
      { taskIds: [a], targetId: b, placement: 'before', group: day(1) },
      { view: byHand },
    );
    expect((await read(a)).do_date).toBe(day(1));
    expect(r.step).toContain(`Do date → ${words(day(1))}`);
    const order = (await liveTasks(t))
      .filter((x) => x.parent_id === null)
      .sort((x, y) => (String(x.order_key) < String(y.order_key) ? -1 : 1));
    expect(order.map((x) => x.title)).toEqual(['A', 'B']);
  });

  it('[TREE-06] [DATA-48] a fixed time shown on another day here moves by days, so it lands in the group it was dropped in', async () => {
    t = createTestCore({ clock: fixedClock(undefined, 'America/New_York') });
    s = await t.schema();
    today = t.ctx.clock.today();
    const byDue = await groupedBy('due_date');
    const a = await t.task({ title: 'Call', due_date: day(1), due_time: '18:00', inbox: false }); // 18:00 in New York
    const stored = await read(a);
    const into = (d: IsoDate) => groupDropOf(s, byDue, d, 'Europe/Stockholm')!; // shown on the next day there
    const drop = async (d: IsoDate) => {
      let set: string[] = [];
      await inTx(t.ctx, async (tx) => {
        set = await intoGroup(t.ctx, into(d), [a], { block: [], parent: null });
        if (set.length) await writeGroupValue(tx, t.ctx, into(d), set);
      });
      return set;
    };
    expect(await drop(day(2))).toEqual([]); // already shown on day(2) in Stockholm: nothing written
    expect(await drop(day(3))).toEqual([a]);
    const after = await read(a);
    expect([after.due_date, after.due_time, after.due_zone]).toEqual([day(2), '18:00', stored.due_zone]); // shown on day(3) there
  });

  it('[TREE-06] [PROP-17] an inherited due date: into another day the task gets its own; under “No value” nothing changes, and it says where the date comes from', async () => {
    const byDue = await groupedBy('due_date');
    const parent = await t.task({ title: 'Plan trip', due_date: day(2), inbox: false });
    const kid = await t.task({ title: 'Book train', parentId: parent });
    await run('task.dropOnGroup', { taskIds: [kid], group: day(4) }, { view: byDue });
    expect((await read(kid)).due_date__own).toBe(day(4));
    const other = await t.task({ title: 'Pack', parentId: parent });
    const r = await run('task.dropOnGroup', { taskIds: [other], group: '' }, { view: byDue });
    expect(r.step).toBeUndefined();
    expect(r.events).toContainEqual({
      type: 'unchanged',
      message: 'Due date comes from “Plan trip”: nothing changed.',
    });
  });

  it('[TREE-06] [PROP-17] under “No value”, a task with its own due date whose parent passes one down is left alone, and it says where the date would come from', async () => {
    const byDue = await groupedBy('due_date');
    const parent = await t.task({ title: 'Plan trip', due_date: day(2), inbox: false });
    const kid = await t.task({ title: 'Book train', parentId: parent, due_date: day(4) });
    const r = await run('task.dropOnGroup', { taskIds: [kid], group: '' }, { view: byDue });
    expect(r.step).toBeUndefined();
    expect((await read(kid)).due_date__own).toBe(day(4));
    expect(r.events).toContainEqual({
      type: 'unchanged',
      message: 'Due date comes from “Plan trip”: nothing changed.',
    });
  });

  it('[TREE-06] [DROP-11] several dropped together each move to the day; one inheriting from a dropped parent follows it', async () => {
    const byDue = await groupedBy('due_date');
    const parent = await t.task({ title: 'P', due_date: day(1), inbox: false });
    const own = await t.task({ title: 'Own', parentId: parent, due_date: day(2) });
    const follows = await t.task({ title: 'Follows', parentId: parent });
    await run('task.dropOnGroup', { taskIds: [parent, own, follows], group: day(5) }, { view: byDue });
    expect([(await read(parent)).due_date, (await read(own)).due_date, (await read(follows)).due_date__own]).toEqual([
      day(5),
      day(5),
      null,
    ]); // the follower inherits day(5) from its parent, so it holds none of its own
    expect((await read(follows)).due_date).toBe(day(5));
  });

  it('[TREE-06] [DATA-63] under “No value” its own date is cleared; a do date set by a drop takes the task out of the Inbox', async () => {
    const upcoming = await groupedBy('do_date');
    const a = await t.task({ title: 'A', do_date: day(1), inbox: false });
    expect((await run('task.dropOnGroup', { taskIds: [a], group: '' }, { view: upcoming })).step).toBe(
      'Do date cleared',
    );
    expect((await read(a)).do_date).toBeNull();
    const inboxed = await t.task({ title: 'Inboxed', inbox: true });
    await run('task.dropOnGroup', { taskIds: [inboxed], group: day(2) }, { view: upcoming });
    expect([(await read(inboxed)).do_date, (await read(inboxed)).inbox]).toEqual([day(2), false]);
  });

  it('[TREE-06] [VIEW-18] reads the group against the view: a date group’s day, “No value”, none for a key that is no day', async () => {
    const upcoming = await groupedBy('do_date');
    expect(groupDropOf(s, upcoming, day(1), 'UTC')).toMatchObject({ kind: 'date', field: 'do_date', day: day(1) });
    expect(groupDropOf(s, upcoming, '', 'UTC')).toMatchObject({ kind: 'date', day: null });
    expect(groupDropOf(s, upcoming, 'not a day', 'UTC')).toBeUndefined();
  });
});

describe('a “No value” drop whose value a parent passes down says so, for a choice too (ADR 266 decision 6)', () => {
  /** Priority inherited, a view grouped by it, and a parent at P1; drops `kid` (its own priority `own`, or none) on “No value”. */
  const dropUnderP1 = async (own: string | null) => {
    await addMockProperties(t);
    s = await t.schema();
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    s = await t.schema();
    const byPriority = await byPriorityView(t, s);
    const parent = await t.task({ title: 'Todo app', props: { priority: optionId(s, 'priority', 'P1') } });
    const props = own === null ? {} : { priority: optionId(s, 'priority', own) };
    const kid = await t.task({ title: 'Kid', parentId: parent, props });
    return run('task.dropOnGroup', { taskIds: [kid], group: '' }, { view: byPriority });
  };
  const fromParent = { type: 'unchanged', message: 'Priority comes from “Todo app”: nothing changed.' };

  it('[TREE-06] [PROP-17] “Priority comes from …: nothing changed.”, in place of “Already in No value”', async () => {
    expect((await dropUnderP1(null)).events).toContainEqual(fromParent);
  });

  it('[TREE-06] [PROP-17] a task with its own priority whose parent passes one down: left alone, and it says where it would come from', async () => {
    const r = await dropUnderP1('P2');
    expect(r.step).toBeUndefined();
    expect(r.events).toContainEqual(fromParent);
  });
});

describe('a new task made in a date group (ADR 266 decision 7)', () => {
  const make = async (
    view: View,
    args: { title: string; group?: string; values?: QuickValues },
    selection: string[] = [],
  ) => {
    const { ctx } = commandContext(t, { view, selection });
    await registry.run('task.newBelow' as never, ctx, args as never);
    return (await liveTasks(t)).find((r) => r.title === args.title)!.id;
  };
  const typed = (v: Partial<QuickValues>): QuickValues => ({ tags: [], props: {}, ...v });

  it('[CMD-29] takes the group’s day; a date typed wins; a time typed alone takes the group’s day, not today; “No value”, none', async () => {
    const upcoming = await groupedBy('do_date');
    const b = await t.task({ title: 'B', do_date: day(2), inbox: false });
    expect((await read(await make(upcoming, { title: 'Below B', group: day(2) }, [b]))).do_date).toBe(day(2));
    const dated = await make(upcoming, { title: 'Dated', group: day(2), values: typed({ do_date: day(5) }) }, [b]);
    expect((await read(dated)).do_date).toBe(day(5));
    const timed = await read(
      await make(upcoming, { title: 'Call Bob', group: day(2), values: typed({ do_time: '17:00' }) }, [b]),
    );
    expect([timed.do_date, timed.do_time]).toEqual([day(2), '17:00']);
    expect((await read(await make(upcoming, { title: 'Undated', group: '' }, [b]))).do_date).toBeNull();
  });

  it('[CMD-29] [DATA-53] a repeat typed with it starts from the group’s day: “every mon” in a later day’s group lands on the Monday after it', async () => {
    const upcoming = await groupedBy('do_date');
    const later = day(10); // past the next Monday from today
    const b = await t.task({ title: 'B', do_date: later, inbox: false });
    const id = await make(
      upcoming,
      { title: 'Weekly', group: later, values: typed({ repeat: { phrase: 'every mon', time: null } }) },
      [b],
    );
    const d = (await read(id)).do_date!;
    expect(d >= later && d < addDays(later, 7)).toBe(true); // from the group's day, not today's next Monday
    expect(new Date(`${d}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it('[CMD-29] [DATA-48] a subtask that would inherit the group’s day as shown here gets none of its own (a fixed time shown on the next day)', () => {
    // 18:00 in New York on day(1) is 00:00 on day(2) in Stockholm: the parent is drawn in day(2)'s group there
    const passed = {
      due_date: day(1),
      due_time: '18:00',
      due_zone: 'America/New_York',
      due_at: `${day(1)}T22:00:00.000Z`,
    };
    const inStockholm = { values: passed, timeZone: 'Europe/Stockholm' };
    expect(withGroupDay({}, { kind: 'date', field: 'due_date', day: day(2) }, inStockholm)).toEqual({});
    expect(withGroupDay({}, { kind: 'date', field: 'due_date', day: day(1) }, inStockholm)).toEqual({
      due_date: day(1),
    });
  });

  it('[CMD-29] [UI-68] [CMD-60] the summary line’s repeat dates start from the group’s day, as the write does', async () => {
    const upcoming = await groupedBy('do_date');
    const later = day(10);
    const b = await t.task({ title: 'B', do_date: later, inbox: false });
    const values = typed({ repeat: { phrase: 'every mon', time: null } });
    const at = { kind: 'below', after: b } as const;
    const preview = async (group: string | undefined) =>
      previewNewTaskRepeat(t.ctx, s, {
        ...(await newTaskInputAt(t.ctx, s, at, { title: 'Weekly', values, ...(group === undefined ? {} : { group }) })),
        viewId: upcoming.id,
      });
    const id = await make(upcoming, { title: 'Weekly', group: later, values }, [b]);
    const written = (await read(id)).do_date;
    const shown = await preview(later);
    expect(shown?.ok && shown.value.dates.do_date?.date).toBe(written); // the line's date is the write's
    const ungrouped = await preview(undefined);
    expect(ungrouped?.ok && ungrouped.value.dates.do_date?.date).not.toBe(written); // without the group: today's next Monday
  });

  it('[CMD-29] [UI-68] [CMD-60] in a due date’s group, a repeat anchored on a typed do date moves the group’s day too, on the line as in the write', async () => {
    const byDue = await groupedBy('due_date');
    const later = day(20);
    const b = await t.task({ title: 'B', due_date: later, inbox: false });
    const values = typed({ do_date: day(1), repeat: { phrase: 'every fri', time: null } });
    const at = { kind: 'below', after: b } as const;
    const input = await newTaskInputAt(t.ctx, s, at, { title: 'Report', values, group: later });
    const shown = await previewNewTaskRepeat(t.ctx, s, { ...input, viewId: byDue.id });
    const id = await make(byDue, { title: 'Report', group: later, values }, [b]);
    const written = await read(id);
    expect(written.due_date).not.toBe(later); // the repeat's move shifted it from the group's day
    expect(shown?.ok && [shown.value.dates.do_date?.date, shown.value.dates.due_date?.date]).toEqual([
      written.do_date,
      written.due_date,
    ]);
  });

  it('[CMD-29] [UI-68] the summary line’s day is the one the command writes, worked out where the row is', async () => {
    const upcoming = await groupedBy('do_date');
    const b = await t.task({ title: 'B', do_date: day(2), inbox: false });
    const input = await newTaskInputAt(
      t.ctx,
      s,
      { kind: 'below', after: b },
      { title: '', values: typed({}), group: day(2) },
    );
    expect(await previewNewTaskGroup(t.ctx, s, { ...input, viewId: upcoming.id })).toEqual({
      kind: 'date',
      field: 'do_date',
      day: day(2),
    });
  });
});
