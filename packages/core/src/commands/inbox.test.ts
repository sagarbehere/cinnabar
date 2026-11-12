// The Inbox, Someday and inherited fields (ADR 019, ADR 020): how tasks enter and leave views
// through their fields, how branches follow their parent, and how new tasks are placed.
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSchema, queryTasks } from '../query';
import { inTx } from '../tx';
import { setPropertyTx } from '../tasks';
import { addMockProperties, commandContext, createTestCore, readTask, type TestCore, runOp, propertyIdOf } from '../testing';
import { blankTaskRow, planViewRules } from '../drop-rules';
import { applyChangesTx } from '../into-view';
import { seedNewAccount, getView } from '../views';
import { builtinViewId } from '../ids';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';
import { createView } from '../operations/views';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { parseQuickEntry } from '../quick-entry';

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
const run = async <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) => { // `args` is typed by `ArgsThen`
  const emitted = await registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));
  events.push(...emitted);
  return emitted;
};
const view = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));
const get = (id: string) => readTask(t, id);
const lastCreated = () => events.filter((e) => e.type === 'created').at(-1) as Extract<CommandEvent, { type: 'created'; kind: 'task' }>;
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
    const parent = await t.task({ title: 'Parent', someday: true, due_date: '2026-10-10', deadline: '2026-10-20', do_date: '2026-10-01' });
    const child = await t.task({ title: 'Child', parentId: parent });
    const own = await t.task({ title: 'Own deadline', parentId: parent, deadline: '2026-11-01' });
    expect(await get(child)).toMatchObject({ someday: true, due_date: '2026-10-10', deadline: '2026-10-20', do_date: null, deadline__own: null, deadline__from: parent });
    expect(await get(own)).toMatchObject({ deadline: '2026-11-01', deadline__from: own }); // nearest wins, even if later
    expect((await members('someday')).has(child)).toBe(true);
    expect((await members('anytime')).has(child)).toBe(false);
  });

  it('[PROP-17] a property can be inherited, and built-in inheritance can be switched off', async () => {
    await addMockProperties(t);
    const parent = await t.task({ title: 'Parent', deadline: '2026-10-20' });
    const child = await t.task({ title: 'Child', parentId: parent });
    let schema = await t.schema();
    await inTx(t.ctx, (tx) => setPropertyTx(tx, t.ctx, schema, parent, 'energy', schema.properties.find((p) => p.key === 'energy')!.options[0]!.id));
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
    await inTx(t.ctx, (tx) => applyChangesTx(tx, t.ctx, schema, { taskId: child, changes: [{ field: 'someday', action: 'clear' }] }));
    expect(await get(child)).toMatchObject({ someday: true, someday__own: null, someday__from: parent });
  });
});

describe('leaving the Inbox through fields', () => {
  it('[VIEW-12] a do date, a tag or Someday takes a task out; removing them brings it back; E files it for good', async () => {
    const a = await newIn('inbox', 'a');
    const b = await newIn('inbox', 'b');
    const c = await newIn('inbox', 'c');
    const d = await newIn('inbox', 'd');
    await run('task.setDoDate', { date: '2026-09-30' }, { selection: [a] });
    await run('task.setTags', { add: ['work'] }, { selection: [b] });
    await run('task.moveTo', { view: (await view('someday')).id }, { selection: [c] });
    await run('task.markProcessed', undefined, { selection: [d] });
    for (const id of [a, b, c, d]) expect(await inInbox(id)).toBe(false);
    expect((await members('anytime')).has(b)).toBe(true); // tagged, still undated
    await run('task.setTags', { toggle: 'work' }, { selection: [b] });
    expect(await inInbox(b)).toBe(true); // nothing decided about it after all
    // A due date or a deadline doesn't take it out.
    const e = await newIn('inbox', 'e');
    await run('task.setDueDate', { date: '2026-09-30' }, { selection: [e] });
    expect(await inInbox(e)).toBe(true);
  });

  it('[VIEW-12] dragging an Inbox task to Anytime doesn’t file it (it already matches)', async () => {
    const a = await newIn('inbox', 'a');
    await run('task.moveTo', { view: (await view('anytime')).id }, { selection: [a] });
    expect((events.at(-1) as Extract<CommandEvent, { type: 'drop' }>).results[0]?.outcome).toBe('already');
    expect(await inInbox(a)).toBe(true);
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
    expect(registry.all().find((c) => c.id === 'task.markProcessed')?.keys).toEqual([{ keys: 'E', when: expect.any(Function) }]);
  });

  it('[CMD-19] a subtask created in Today gets today’s do date and keeps its parent', async () => {
    const parent = await newIn('today', 'Parent');
    const child = await subtask('today', parent, 'Child');
    expect(await get(child)).toMatchObject({ parent_id: parent, do_date: FIXTURE_TODAY });
  });

  it('[CMD-20] a new task in a view that can’t hold tasks goes to the Inbox, and says so', async () => {
    const id = await runOp(t, createView, { pinned: true, name: 'Mentions the bank', filter: parseText('open & title contains "bank"') });
    const byTitle = await getView(t.ctx, id);
    await run('task.new', { title: 'Call the plumber' }, { view: byTitle });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks');
    expect(lastCreated().kind).toBe('task'); // R-140
    expect(await get(await newIn('logbook', 'Done already'))).toMatchObject({ status: 'done' }); // the Logbook holds tasks
  });

  it('[CMD-60] [CMD-20] a new task’s note ends in the repeat it was made with: after its label, or after the Inbox’s words', async () => {
    const values = parseQuickEntry('Water plants every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;
    await run('task.new', { title: 'Water plants', values });
    expect(lastCreated().note).toBe('New task “Water plants” · Repeats every Mon');
    const id = await runOp(t, createView, { pinned: true, name: 'Mentions the bank', filter: parseText('open & title contains "bank"') });
    await run('task.new', { title: 'Pay the bank', values }, { view: await getView(t.ctx, id) });
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks · Repeats every Mon');
  });

  it('[FILT-24] [CMD-20] [CMD-60] a view filtered by `repeats` can’t hold a new task: it goes to the Inbox, with no repeat', async () => {
    const id = await runOp(t, createView, { pinned: true, name: 'Routines', filter: parseText('open & repeats') });
    await run('task.new', { title: 'Water plants' }, { view: await getView(t.ctx, id) });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Routines can’t hold new tasks');
    expect(await get(lastCreated().id)).toMatchObject({ recurrence: null });
    // [CMD-60] made with a repeat, it goes to the Inbox too, the toast saying so, and then shows in Routines as well
    const values = parseQuickEntry('every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;
    await run('task.new', { title: 'Water plants', values }, { view: await getView(t.ctx, id) });
    expect(lastCreated().note).toBe('Added to Inbox: Routines can’t hold new tasks · Repeats every Mon');
    const routines = await queryTasks(t.ctx, await loadSchema(t.ctx), { filter: (await getView(t.ctx, id)).filter });
    expect(routines.map((r) => r.id)).toContain(lastCreated().id);
    expect(await get(lastCreated().id)).toMatchObject({ inbox: true, do_date: '2026-09-28' });
  });

  it('[CMD-20] [CMD-22] so does N on a top-level task there (it used to skip the Inbox)', async () => {
    const id = await runOp(t, createView, { pinned: true, name: 'Mentions the bank', filter: parseText('open & title contains "bank"') });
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
    const plan = planViewRules(await t.schema(), await view('today'), { ...blankTaskRow(t.ctx), status: 'done' }, false);
    expect(plan).toEqual({ ok: true, alreadyMatches: false, changes: [{ field: 'status', action: 'set', value: 'open' }, { field: 'do_date', action: 'set', value: FIXTURE_TODAY }] });
  });
});
