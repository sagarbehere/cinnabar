// The Inbox, Someday and inherited fields (ADR 019, ADR 020): how tasks enter and leave views
// through their fields, how branches follow their parent, and how new tasks are placed.
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { builtinName, parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSchema, queryTasks } from '../query';
import { inTx } from '../tx';
import { setPropertyTx } from '../tasks';
import {
  addMockProperties,
  commandContext,
  createTestCore,
  optionId,
  readTask,
  repeatStored,
  type TestCore,
  runOp,
  propertyIdOf,
} from '../testing';
import { blankTaskRow, planViewRules, type DropRule } from '../drop-rules';
import { applyChangesTx } from '../into-view';
import { seedNewAccount, getView } from '../views';
import { builtinViewId } from '../ids';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';
import { createView, setViewPinned } from '../operations/views';
import { createProperty } from '../operations/properties';
import { dateEditValue } from '../date-group';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { parseQuickEntry, type QuickValues } from '../quick-entry';
import { renameTag } from '../operations/tags';
import { setRepeat, skipOccurrence } from '../operations/repeats';
import { createTask, updateTasks } from '../operations/tasks';
import { dropChangesText } from './change-words';
import { previewRowEditRepeat } from '../typed-tasks';
import { asChanged } from '../changed';
import type { RowEdit } from '../row-edit';

let t: TestCore;
let ctx: CommandContext;
let events: CommandEvent[];
const registry = createDefaultRegistry();

beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
  events = [];
  ({ ctx } = commandContext(t));
});

function parseText(text: string) {
  const r = parseFilter(text, { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
}
const run = async <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) => {
  // `args` is typed by `ArgsThen`
  const emitted = await registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));
  events.push(...emitted);
  return emitted;
};
const view = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));
const get = (id: string) => readTask(t, id);
const lastCreated = () =>
  events.filter((e) => e.type === 'created').at(-1) as Extract<CommandEvent, { type: 'created'; kind: 'task' }>;
const newIn = async (key: string | null, title: string) => {
  await run('task.new', { title }, key ? { view: await view(key) } : {});
  return lastCreated().id;
};
const subtask = async (key: string, parent: string, title: string) => {
  await run('task.newSubtask', { title }, { view: await view(key), selection: [parent] });
  return lastCreated().id;
};
/** The tasks a built-in view shows (matches only). */
const members = async (key: string) => {
  const rows = await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: (await view(key)).filter });
  return new Set(rows.map((r) => r.id));
};
const inInbox = async (id: string) => (await members('inbox')).has(id);

describe('inherited fields', () => {
  it('[DATA-28] [CMD-19] a subtask created in the Inbox inherits the parent’s inbox instead of setting its own', async () => {
    const parent = await newIn('inbox', 'Plan the trip');
    const child = await subtask('inbox', parent, 'Book flights');
    expect(await get(parent)).toMatchObject({ inbox: true, inbox__own: true });
    expect(await get(child)).toMatchObject({ parent_id: parent, inbox: true, inbox__own: null, inbox__from: parent });
  });

  it('[VIEW-14] dropping a parent on the Inbox brings its whole branch; Mark processed on a subtask takes only it out', async () => {
    const parent = await newIn('anytime', 'CM-Todo development');
    const a = await subtask('anytime', parent, 'Design');
    const b = await subtask('anytime', parent, 'Build');
    await run('task.moveTo', { view: (await view('inbox')).id }, { selection: [parent] });
    expect([await inInbox(parent), await inInbox(a), await inInbox(b)]).toEqual([true, true, true]);
    await run('task.markProcessed', undefined, { selection: [a] });
    expect([await inInbox(parent), await inInbox(a), await inInbox(b)]).toEqual([true, false, true]);
    await run('task.markProcessed', undefined, { selection: [parent] });
    expect([await inInbox(parent), await inInbox(b)]).toEqual([false, false]);
  });

  it('[DATA-30] [DATA-31] someday, due date and deadline are inherited by default; the do date isn’t', async () => {
    const parent = await t.task({
      title: 'Parent',
      someday: true,
      due_date: '2026-10-10',
      deadline: '2026-10-20',
      do_date: '2026-10-01',
    });
    const child = await t.task({ title: 'Child', parentId: parent });
    const own = await t.task({ title: 'Own deadline', parentId: parent, deadline: '2026-11-01' });
    expect(await get(child)).toMatchObject({
      someday: true,
      due_date: '2026-10-10',
      deadline: '2026-10-20',
      do_date: null,
      deadline__own: null,
      deadline__from: parent,
    });
    expect(await get(own)).toMatchObject({ deadline: '2026-11-01', deadline__from: own }); // nearest wins, even if later
    expect((await members('someday')).has(child)).toBe(true);
    expect((await members('anytime')).has(child)).toBe(false);
  });

  it('[PROP-17] a property can be inherited, and built-in inheritance can be switched off', async () => {
    await addMockProperties(t);
    const parent = await t.task({ title: 'Parent', deadline: '2026-10-20' });
    const child = await t.task({ title: 'Child', parentId: parent });
    let schema = await t.schema();
    await inTx(t.ctx, (tx) =>
      setPropertyTx(
        tx,
        t.ctx,
        schema,
        parent,
        'energy',
        schema.properties.find((p) => p.key === 'energy')!.options[0]!.id,
      ),
    );
    expect((await get(child)).energy).toBeNull();
    await run('property.update', { id: await propertyIdOf(t, 'energy'), edit: { inherited: true } });
    schema = await t.schema();
    expect((await get(child)).energy).toBe(schema.properties.find((p) => p.key === 'energy')!.options[0]!.id);
    await run('settings.setInherited', { field: 'deadline', inherited: false });
    expect((await get(child)).deadline).toBeNull();
  });

  it('[INV-26] clearing an inherited field in a drop makes it inherit again', async () => {
    const parent = await t.task({ title: 'Parent', someday: true });
    const child = await t.task({ title: 'Child', parentId: parent, someday: false });
    expect(await get(child)).toMatchObject({ someday: false, someday__own: false });
    const schema = await t.schema();
    await inTx(t.ctx, (tx) =>
      applyChangesTx(tx, t.ctx, schema, { taskId: child, changes: [{ field: 'someday', action: 'clear' }] }),
    );
    expect(await get(child)).toMatchObject({ someday: true, someday__own: null, someday__from: parent });
  });
});

describe('leaving the Inbox through fields', () => {
  it('[VIEW-12] [DATA-63] a do date, a tag or Someday takes a task out for good; removing them leaves it processed; E files it too', async () => {
    const a = await newIn('inbox', 'a');
    const b = await newIn('inbox', 'b');
    const c = await newIn('inbox', 'c');
    const d = await newIn('inbox', 'd');
    await run('task.setDoDate', { date: '2026-09-30' }, { selection: [a] });
    await run('task.setTags', { add: ['work'] }, { selection: [b] });
    await run('task.moveTo', { view: (await view('someday')).id }, { selection: [c] });
    await run('task.markProcessed', undefined, { selection: [d] });
    for (const id of [a, b, c, d]) expect(await get(id)).toMatchObject({ inbox: false, inbox__own: false });
    await run('task.setTags', { toggle: 'work' }, { selection: [b] });
    await run('task.setDoDate', { date: null }, { selection: [a] });
    expect([await inInbox(a), await inInbox(b)]).toEqual([false, false]); // decided about: they stay out, in Anytime
    expect([(await members('anytime')).has(a), (await members('anytime')).has(b)]).toEqual([true, true]);
    // A due date or a deadline decides nothing.
    const e = await newIn('inbox', 'e');
    await run('task.setDueDate', { date: '2026-09-30' }, { selection: [e] });
    expect(await inInbox(e)).toBe(true);
  });

  it('[VIEW-12] [DROP-05] dragging an Inbox task to Anytime processes it, though it already matches; Undo puts it back', async () => {
    const a = await newIn('inbox', 'a');
    await run('task.moveTo', { view: (await view('anytime')).id }, { selection: [a] });
    expect((events.at(-1) as Extract<CommandEvent, { type: 'drop' }>).results[0]).toMatchObject({
      outcome: 'changed',
      changes: [{ field: 'inbox', action: 'set', value: false }],
    });
    expect(await inInbox(a)).toBe(false);
    await run('edit.undo');
    expect(await inInbox(a)).toBe(true);
    await run('task.moveTo', { view: (await view('inbox')).id }, { selection: [a] }); // among the Inbox's own tasks: nothing
    expect((events.at(-1) as Extract<CommandEvent, { type: 'drop' }>).results[0]?.outcome).toBe('already');
  });

  it('[TREE-15] filing under a task outside the Inbox takes it out; to the top level it keeps what it had; dates stay', async () => {
    const project = await newIn('anytime', 'Home');
    const capture = await newIn('inbox', 'Fix the tap');
    await run('task.setDueDate', { date: '2026-10-05' }, { selection: [capture] });
    await run('task.moveTo', { task: project }, { selection: [capture] });
    expect(await inInbox(capture)).toBe(false);
    expect(await get(capture)).toMatchObject({ inbox__own: null, due_date: '2026-10-05', due_date__own: '2026-10-05' });

    const parent = await newIn('inbox', 'Trip');
    const child = await subtask('inbox', parent, 'Visa');
    await run('task.moveTo', { task: null }, { selection: [child] });
    expect(await get(child)).toMatchObject({ parent_id: null, inbox__own: true }); // inherited yes became its own
    expect(await inInbox(child)).toBe(true);
  });

  it('[VIEW-13] tasks created outside a view are in the Inbox; subtasks inherit', async () => {
    const top = await newIn(null, 'A thought');
    expect(await inInbox(top)).toBe(true);
    await run('task.newSubtask', { title: 'Detail' }, { selection: [top] });
    expect(await get(lastCreated().id)).toMatchObject({ inbox: true, inbox__own: null });
  });

  it('[CMD-18] Mark processed is E', () => {
    expect(registry.all().find((c) => c.id === 'task.markProcessed')?.keys).toEqual([
      { keys: 'E', when: expect.any(Function) },
    ]);
  });

  it('[CMD-19] a subtask created in Today gets today’s do date and keeps its parent', async () => {
    const parent = await newIn('today', 'Parent');
    const child = await subtask('today', parent, 'Child');
    expect(await get(child)).toMatchObject({ parent_id: parent, do_date: FIXTURE_TODAY });
  });

  it('[CMD-20] a new task in a view that can’t hold tasks goes to the Inbox, and says so', async () => {
    const id = await runOp(t, createView, {
      pinned: true,
      name: 'Mentions the bank',
      filter: parseText('open & title contains "bank"'),
    });
    const byTitle = await getView(t.ctx, id);
    await run('task.new', { title: 'Call the plumber' }, { view: byTitle });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks');
    expect(lastCreated().kind).toBe('task'); // R-140
    expect(await get(await newIn('logbook', 'Done already'))).toMatchObject({ status: 'done' }); // the Logbook holds tasks
  });

  it('[CMD-20] [DATA-63] typed with a date or a tag there, it is created processed, and the toast names where it went', async () => {
    const byTitle = await getView(
      t.ctx,
      await runOp(t, createView, {
        pinned: true,
        name: 'Mentions the bank',
        filter: parseText('open & title contains "bank"'),
      }),
    );
    await run('task.new', { title: 'Typed', values: typed('call the plumber today') }, { view: byTitle });
    expect(lastCreated().note).toBe('Added to Today: Mentions the bank can’t hold new tasks');
    await run('task.new', { title: 'Typed', values: typed('call the plumber #home') }, { view: byTitle });
    expect(lastCreated().note).toBe('Added to Anytime: Mentions the bank can’t hold new tasks');
    expect(await get(lastCreated().id)).toMatchObject({ inbox: false, tags: ['home'] });
    await inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: builtinViewId(t.ctx, 'inbox'), pinned: false })); // [VIEW-16]
    await run('task.new', { title: 'Typed', values: typed('call the plumber') }, { view: byTitle });
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks'); // left in the Inbox: it says so
    // an explicit Inbox beside a tag keeps the flag, but the Inbox doesn't show it: the toast names where it shows
    await run('task.new', { title: 'Typed', values: typed('call the plumber /inbox #home') }, { view: byTitle });
    expect(await get(lastCreated().id)).toMatchObject({ inbox: true, tags: ['home'] });
    expect(lastCreated().note).toBe('Added to Anytime: Mentions the bank can’t hold new tasks');
  });

  it('[CMD-60] [CMD-20] a new task’s note ends in the repeat it was made with: after its label, or after the words saying where it went', async () => {
    const values = parseQuickEntry('Water plants every mon', {
      properties: [],
      today: FIXTURE_TODAY,
      weekStart: 1,
    }).values;
    await run('task.new', { title: 'Water plants', values });
    expect(lastCreated().note).toBe('New task “Water plants” · Repeats every Mon');
    const id = await runOp(t, createView, {
      pinned: true,
      name: 'Mentions the bank',
      filter: parseText('open & title contains "bank"'),
    });
    await run('task.new', { title: 'Pay the bank', values }, { view: await getView(t.ctx, id) });
    expect(lastCreated().note).toBe('Added to Upcoming: Mentions the bank can’t hold new tasks · Repeats every Mon'); // processed by its date ([DATA-63])
  });

  it('[FILT-24] [CMD-20] [CMD-60] [DATA-63] a view filtered by `repeats` can’t hold a new task: it goes to the Inbox, with no repeat', async () => {
    const id = await runOp(t, createView, { pinned: true, name: 'Routines', filter: parseText('open & repeats') });
    await run('task.new', { title: 'Water plants' }, { view: await getView(t.ctx, id) });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Routines can’t hold new tasks');
    expect(await get(lastCreated().id)).toMatchObject({ recurrence: null });
    // made with a repeat, it shows in Routines as well, and the repeat's first do date processes it ([DATA-63])
    const values = parseQuickEntry('every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;
    await run('task.new', { title: 'Water plants', values }, { view: await getView(t.ctx, id) });
    expect(lastCreated().note).toBe('Added to Upcoming: Routines can’t hold new tasks · Repeats every Mon');
    const routines = await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: (await getView(t.ctx, id)).filter });
    expect(routines.map((r) => r.id)).toContain(lastCreated().id);
    expect(await get(lastCreated().id)).toMatchObject({ inbox: false, inbox__own: false, do_date: '2026-09-28' });
  });

  it('[CMD-20] [CMD-22] so does N on a top-level task there (it used to skip the Inbox)', async () => {
    const id = await runOp(t, createView, {
      pinned: true,
      name: 'Mentions the bank',
      filter: parseText('open & title contains "bank"'),
    });
    const first = await t.task({ title: 'Pay the bank' });
    await run('task.newBelow', { title: 'Call the bank' }, { view: await getView(t.ctx, id), selection: [first] });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks');
  });

  it('[DROP-12] [VIEW-15] All tasks shows everything, completed too, and new tasks there go to the Inbox', async () => {
    const done = await t.task({ title: 'Done', status: 'done' });
    const created = await newIn('all', 'Captured in All tasks');
    expect(await inInbox(created)).toBe(true);
    const all = await members('all');
    expect([all.has(done), all.has(created)]).toEqual([true, true]);
  });

  it('[DROP-03] Today: the explicit do → today settles the "any", and status → open is still inferred', async () => {
    const plan = planViewRules(
      await t.schema(),
      await view('today'),
      { ...blankTaskRow(t.ctx), status: 'done' },
      false,
    );
    expect(plan).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [
        { field: 'status', action: 'set', value: 'open' },
        { field: 'do_date', action: 'set', value: FIXTURE_TODAY },
      ],
    });
  });
});

// ADR 216 as amended, by entry point: what a decision about a task does to its Inbox and Someday, and what isn't a
// decision. The rule's own cases are `decisions.test.ts`; every operation is classified in tests/integration/decision-operations.test.ts.
const lastDrop = () => events.filter((e) => e.type === 'drop').at(-1) as Extract<CommandEvent, { type: 'drop' }>;
const typed = (text: string): QuickValues =>
  parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;
/** A task typed in a view's entry row (or with no view open), as `task.new` sends it. */
const newTyped = async (key: string | null, text: string) => {
  await run('task.new', { title: 'Typed', values: typed(text) }, key ? { view: await view(key) } : {});
  return lastCreated().id;
};
const ownView = async (filter: string, drop_rules: DropRule[] = []) =>
  getView(t.ctx, await runOp(t, createView, { pinned: true, name: filter, filter: parseText(filter), drop_rules }));
const words = { titleOf: () => undefined, valueText: () => undefined, nameOf: builtinName, keyOf: () => undefined };

describe('a decision takes a task out of the Inbox for good (ADR 216)', () => {
  it('[DATA-63] [VIEW-13] a task typed with a date or a tag is created processed; one typed bare is in the Inbox', async () => {
    expect(await get(await newTyped(null, 'pay rent fri'))).toMatchObject({ inbox: false, inbox__own: false });
    expect(await get(await newTyped('all', 'pay rent #home'))).toMatchObject({ inbox: false }); // All tasks' inbox → yes is a default
    expect(await get(await newTyped(null, 'a thought'))).toMatchObject({ inbox: true, inbox__own: true });
  });

  it('[DATA-63] an Inbox asked for with the decision stays: /inbox typed, the agent’s inbox: true; the Inbox’s entry row is no exception', async () => {
    expect(await get(await newTyped(null, 'call mum tomorrow /inbox'))).toMatchObject({
      inbox: true,
      do_date: '2026-09-28',
    });
    const agent = await runOp(t, createTask, { title: 'Agent', do_date: FIXTURE_TODAY, inbox: true });
    expect(await get(agent.id)).toMatchObject({ inbox: true });
    const errand = await newTyped('inbox', 'buy milk #errand'); // a tag can't stay in the Inbox: a decision (ADR 216's amendment, point 7)
    expect(await get(errand)).toMatchObject({ inbox: false, tags: ['errand'] });
    expect(await get(await newTyped('inbox', 'buy milk #errand /inbox'))).toMatchObject({
      inbox: true,
      tags: ['errand'],
    });
  });

  it('[DATA-63] [CMD-52] the palette, the pickers and the row edit decide; Undo puts the task back', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.somedayYes', undefined, { selection: [a] });
    expect(await get(a)).toMatchObject({ inbox: false, someday: true });
    await run('edit.undo');
    expect(await get(a)).toMatchObject({ inbox: true, someday: false });
    await run('task.rename', asChanged<RowEdit>({ values: typed('#calls') }), { selection: [a] });
    expect(await get(a)).toMatchObject({ inbox: false, tags: ['calls'] });
  });

  it('[VIEW-14] [DATA-63] a parent given a do date takes its following subtasks out with it; one holding its own yes stays', async () => {
    const parent = await t.task({ title: 'Trip' });
    const follows = await t.task({ title: 'Visa', parentId: parent });
    const own = await t.task({ title: 'Pack', parentId: parent, inbox: true });
    await run('task.setDoDate', { date: '2026-10-01' }, { selection: [parent] });
    expect([(await get(parent)).inbox, (await get(follows)).inbox, (await get(own)).inbox]).toEqual([
      false,
      false,
      true,
    ]);
    expect(await get(follows)).toMatchObject({ inbox__own: null }); // the parent's own value only
  });

  it('[DROP-05] [DATA-63] a drop onto a view processes, but where the view’s filter requires the Inbox; All tasks requires nothing', async () => {
    const a = await t.task({ title: 'a' });
    await run('task.moveTo', { view: (await view('all')).id }, { selection: [a] });
    expect(lastDrop().results[0]).toMatchObject({
      outcome: 'changed',
      changes: [{ field: 'inbox', action: 'set', value: false }],
    });
    const work = await ownView('inbox & #work');
    const b = await t.task({ title: 'b' });
    await run('task.moveTo', { view: work.id }, { selection: [b] });
    expect(await get(b)).toMatchObject({ inbox: true, tags: ['work'] });
  });
});

describe('what a view asks for (ADR 216 decision 1)', () => {
  it('[DROP-05] [DATA-63] an Inbox task moved to Today is dated today and leaves the Inbox; the toast says so', async () => {
    const a = await newIn('inbox', 'a');
    await run('task.moveTo', { view: (await view('today')).id }, { selection: [a] });
    expect(await get(a)).toMatchObject({ inbox: false, inbox__own: false, do_date: FIXTURE_TODAY });
    expect(dropChangesText(lastDrop().results[0]!.changes, { ...words, clock: t.ctx.clock })).toBe(
      'Do date → Sun 27 Sep · out of the Inbox',
    );
  });

  it('[DATA-63] [DROP-12] a view whose rule inbox → yes its `any` needs keeps the task: dropped or typed with a tag, it lands there', async () => {
    const urgent = await ownView('open & (inbox | #urgent)', [{ field: 'inbox', action: 'set', value: true }]);
    const a = await t.task({ title: 'a', inbox: false });
    await run('task.moveTo', { view: urgent.id }, { selection: [a] });
    expect(lastDrop().results[0]).toMatchObject({
      outcome: 'changed',
      changes: [{ field: 'inbox', action: 'set', value: true }],
    });
    await run('task.new', { title: 'Typed', values: typed('call the bank #calls') }, { view: urgent });
    const typedThere = lastCreated().id;
    expect(await get(typedThere)).toMatchObject({ inbox: true, tags: ['calls'] });
    const shown = await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: urgent.filter });
    expect(shown.map((r) => r.id)).toEqual(expect.arrayContaining([a, typedThere]));
  });
});

describe('what a view asks for of a task as created (ADR 216’s amendment, point 7)', () => {
  it('[DATA-63] a rule inbox → yes a typed value makes the view need is kept: "call #home" in `inbox | no tags` stays there', async () => {
    const view = await ownView('open & (inbox | no tags)', [{ field: 'inbox', action: 'set', value: true }]);
    await run('task.new', { title: 'Typed', values: typed('call #home') }, { view });
    const id = lastCreated().id;
    expect(await get(id)).toMatchObject({ inbox: true, tags: ['home'] });
    expect((await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: view.filter })).map((r) => r.id)).toContain(id);
  });
});

describe('the check reads the task as it will be written (ADR 216’s amendment, point 7)', () => {
  it('[DATA-63] [CMD-29] a priority from the entry row’s group counts as one typed: `inbox | priority = P1` lets the tag process it either way', async () => {
    await addMockProperties(t);
    const schema = await t.schema();
    const p1 = optionId(schema, 'priority', 'P1');
    const filter = parseFilter('open & (inbox | priority = P1)', schema.filter);
    if (!filter.ok) throw new Error(filter.error.message);
    const view = await getView(
      t.ctx,
      await runOp(t, createView, {
        pinned: true,
        name: 'Urgent',
        filter: filter.filter,
        drop_rules: [{ field: 'inbox', action: 'set', value: true }],
        group_by: { by: 'field', field: schema.properties.find((x) => x.key === 'priority')!.key },
      }),
    );
    await run('task.new', { title: 'x', values: typed('x #home'), group: p1 }, { view });
    const fromGroup = lastCreated().id;
    await run('task.new', { title: 'y', values: { ...typed('y #home'), props: { priority: p1 } } }, { view });
    const typedP1 = lastCreated().id;
    for (const id of [fromGroup, typedP1])
      expect(await get(id)).toMatchObject({ inbox: false, priority: p1, tags: ['home'] });
  });

  const viewOf = async (filter: string, rules: DropRule[]) => {
    const parsed = parseFilter(filter, (await t.schema()).filter);
    if (!parsed.ok) throw new Error(parsed.error.message);
    return getView(
      t.ctx,
      await runOp(t, createView, { pinned: true, name: filter, filter: parsed.filter, drop_rules: rules }),
    );
  };

  it('[DATA-63] [DROP-12] a status the view’s rules set counts: in `done & (inbox | #x)`, "y #home" keeps its flag and stays there', async () => {
    const view = await viewOf('done & (inbox | #x)', [
      { field: 'status', action: 'set', value: 'done' },
      { field: 'inbox', action: 'set', value: true },
    ]);
    await run('task.new', { title: 'y', values: typed('y #home') }, { view });
    const id = lastCreated().id;
    expect(await get(id)).toMatchObject({ status: 'done', inbox: true, tags: ['home'] });
    expect((await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: view.filter })).map((r) => r.id)).toContain(id);
  });

  it('[DATA-63] [DATA-07] a task the rules create done is read completed now: `completed = today | inbox` holds it without its flag', async () => {
    const view = await viewOf('completed = today | inbox', [
      { field: 'status', action: 'set', value: 'done' },
      { field: 'inbox', action: 'set', value: true },
    ]);
    await run('task.new', { title: 'w', values: typed('w #home') }, { view });
    const id = lastCreated().id;
    expect(await get(id)).toMatchObject({ status: 'done', inbox: false, tags: ['home'] });
    expect((await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: view.filter })).map((r) => r.id)).toContain(id);
  });

  it('[DATA-63] a do time given alone dates the task today, as its insert writes it: that do date is a decision', async () => {
    const made = await runOp(t, createTask, { title: 'x', do_time: '09:00' });
    expect(await get(made.id)).toMatchObject({
      do_date: FIXTURE_TODAY,
      do_time: '09:00',
      inbox: false,
      inbox__own: false,
    });
  });

  it('[DATA-63] [PROP-27] a date property typed with a time only is read on today, as its insert writes it', async () => {
    await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    const view = await viewOf('open & (inbox | review = today)', [{ field: 'inbox', action: 'set', value: true }]);
    await run(
      'task.new',
      { title: 'z', values: { ...typed('z #home'), props: { review: dateEditValue({ time: '17:00' }) } } },
      { view },
    );
    expect(await get(lastCreated().id)).toMatchObject({ inbox: false, review: FIXTURE_TODAY }); // in the view by its date: processed
  });
});

describe('a repeat that gives a task its do date is a decision (ADR 216’s amendment, point 5)', () => {
  it('[DATA-63] [DATA-64] Repeat… on a task with no do date processes it, and takes a Someday one out of Someday', async () => {
    const a = await t.task({ title: 'a', inbox: true });
    const b = await t.task({ title: 'b', inbox: false, someday: true });
    await runOp(t, setRepeat, { ids: [a, b], phrase: 'every mon' });
    expect(await get(a)).toMatchObject({ inbox: false, do_date: '2026-09-28' });
    expect(await get(b)).toMatchObject({ someday: false, someday__own: false, do_date: '2026-09-28' });
  });

  it('[DATA-63] [CMD-60] a repeat typed on a new task or in a row edit processes it; one typed with /inbox keeps the Inbox', async () => {
    expect(await get(await newTyped(null, 'water plants every mon'))).toMatchObject({
      inbox: false,
      do_date: '2026-09-28',
    });
    expect(await get(await newTyped(null, 'water plants every mon /inbox'))).toMatchObject({
      inbox: true,
      do_date: '2026-09-28',
    });
    const a = await t.task({ title: 'a', inbox: true });
    await run('task.rename', asChanged<RowEdit>({ values: typed('every mon') }), { selection: [a] });
    expect(await get(a)).toMatchObject({ inbox: false, do_date: '2026-09-28' });
    const b = await t.task({ title: 'b', inbox: true });
    await run('task.rename', asChanged<RowEdit>({ values: typed('every mon /inbox') }), { selection: [b] });
    expect(await get(b)).toMatchObject({ inbox: true, do_date: '2026-09-28' });
  });

  it('[UI-70] [DATA-64] the row edit’s preview of a typed repeat says what its do date turns off, as saving does', async () => {
    const a = await t.task({ title: 'a', inbox: false, someday: true });
    const edit = asChanged<RowEdit>({ values: typed('every mon') });
    const preview = await previewRowEditRepeat(t.ctx, await t.schema(), { id: a, edit });
    expect(preview).toMatchObject({ ok: true, value: { off: ['someday'] } });
    await run('task.rename', edit, { selection: [a] });
    expect(await get(a)).toMatchObject({ someday: false, someday__own: false, do_date: '2026-09-28' });
    const b = await t.task({ title: 'b', inbox: false, someday: true });
    const asked = await previewRowEditRepeat(t.ctx, await t.schema(), {
      id: b,
      edit: asChanged<RowEdit>({ values: typed('every mon /someday') }),
    });
    expect(asked).toMatchObject({ ok: true, value: { phrase: 'every Mon' } });
    expect(asked?.ok && asked.value.off).toBeUndefined(); // asked for with it: kept
  });

  it('[DATA-63] [DATA-64] a repeat that moves a task’s own do date decides too, as any date changed (ADR 216’s amendment, point 6)', async () => {
    const a = await t.task({ title: 'a', inbox: true, do_date: '2026-09-29' });
    const b = await t.task({ title: 'b', inbox: false, someday: true, do_date: '2026-09-29' });
    await runOp(t, setRepeat, { ids: [a, b], phrase: 'every mon' });
    expect(await get(a)).toMatchObject({ inbox: false, do_date: '2026-10-05' });
    expect(await get(b)).toMatchObject({ someday: false, do_date: '2026-10-05' });
    const c = await t.task({ title: 'c', inbox: true, do_date: '2026-09-28' }); // a Monday already: its date stays, nothing decided
    await runOp(t, setRepeat, { ids: [c], phrase: 'every mon' });
    expect(await get(c)).toMatchObject({ inbox: true, do_date: '2026-09-28' });
  });
});

describe('a do date and Someday exclude each other (ADR 216 decision 3)', () => {
  it('[DATA-64] [DROP-09] a Someday task dropped on Today leaves Someday, and the toast says so', async () => {
    const a = await t.task({ title: 'a', someday: true, inbox: false });
    await run('task.moveTo', { view: (await view('today')).id }, { selection: [a] });
    expect(await get(a)).toMatchObject({ someday: false, someday__own: false, do_date: FIXTURE_TODAY });
    expect(dropChangesText(lastDrop().results[0]!.changes, { ...words, clock: t.ctx.clock })).toBe(
      'Do date → Sun 27 Sep · out of Someday',
    );
  });

  it('[DATA-64] Someday set on a dated task clears its own do date with its time; a do date given takes Someday away', async () => {
    const dated = await t.task({ title: 'a', do_date: '2026-10-01', do_time: '09:00' });
    await run('task.somedayYes', undefined, { selection: [dated] });
    expect(await get(dated)).toMatchObject({ someday: true, do_date: null, do_time: null });
    await run('task.setDoDate', { date: '2026-10-02' }, { selection: [dated] });
    expect(await get(dated)).toMatchObject({ someday: false, do_date: '2026-10-02' });
  });

  it('[DATA-64] both asked for in one action are both kept; a Someday parent keeps its dated subtasks’ dates', async () => {
    expect(await get(await newTyped(null, 'read it tomorrow /someday'))).toMatchObject({
      someday: true,
      do_date: '2026-09-28',
    });
    const parent = await t.task({ title: 'Trip', do_date: '2026-10-01' });
    const sub = await t.task({ title: 'Visa', parentId: parent, do_date: '2026-10-03' });
    await run('task.somedayYes', undefined, { selection: [parent] });
    expect([(await get(parent)).do_date, (await get(sub)).do_date, (await get(sub)).someday]).toEqual([
      null,
      '2026-10-03',
      true,
    ]);
  });
});

describe('what isn’t a decision (ADR 216 decision 4)', () => {
  it('[DATA-64] a value written again decides nothing: Someday: yes on a task already in Someday keeps its do date and Inbox', async () => {
    const both = await t.task({ title: 'a', do_date: '2026-10-01', someday: true, inbox: true });
    await run('task.somedayYes', undefined, { selection: [both] });
    expect(await get(both)).toMatchObject({ someday: true, do_date: '2026-10-01', inbox: true });
    // the row editor, /someday typed on it: the same
    await run('task.rename', asChanged<RowEdit>({ values: typed('/someday') }), { selection: [both] });
    expect(await get(both)).toMatchObject({ someday: true, do_date: '2026-10-01', inbox: true });
  });

  it('[DATA-64] one action asking for both keeps both, though the task already held one of them', async () => {
    const edit = async (id: string, text: string) =>
      run('task.rename', asChanged<RowEdit>({ values: typed(text) }), { selection: [id] });
    const update = async (id: string, patch: { someday: boolean; do_date: string }) =>
      inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids: [id], patch }));
    const parked = () => t.task({ title: 'a', someday: true, do_date: '2026-10-01', inbox: false });
    const dated = () => t.task({ title: 'b', do_date: FIXTURE_TODAY, inbox: false });
    // the row editor: Someday held, a new date; a date held, Someday new
    const a = await parked();
    await edit(a, '/someday tomorrow');
    expect(await get(a)).toMatchObject({ someday: true, do_date: '2026-09-28' });
    const b = await dated();
    await edit(b, '/someday today');
    expect(await get(b)).toMatchObject({ someday: true, do_date: FIXTURE_TODAY });
    // an update (the agent, the palette's fields): the same
    const c = await parked();
    await update(c, { someday: true, do_date: '2026-10-05' });
    expect(await get(c)).toMatchObject({ someday: true, do_date: '2026-10-05' });
    const d = await dated();
    await update(d, { someday: true, do_date: FIXTURE_TODAY });
    expect(await get(d)).toMatchObject({ someday: true, do_date: FIXTURE_TODAY });
  });

  it('[DATA-65] a tag renamed or merged, and a series moving forward, leave a task’s flag as it is', async () => {
    const tagged = await t.task({ title: 'a', tags: ['home'], inbox: true }); // the Inbox asked for: held beside its tag
    await inTx(t.ctx, async (tx) => void (await renameTag(tx, t.ctx, { from: 'home', to: 'house' })));
    expect(await get(tagged)).toMatchObject({ inbox: true, tags: ['house'] });
    const series = await t.task({ title: 'b', do_date: FIXTURE_TODAY, inbox: true, someday: true });
    await repeatStored(t, series, 'FREQ=DAILY');
    await inTx(t.ctx, async (tx) => void (await skipOccurrence(tx, t.ctx, { ids: [series] })));
    expect(await get(series)).toMatchObject({ inbox: true, someday: true, do_date: '2026-09-28' });
  });
});
