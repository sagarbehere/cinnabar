// The Inbox, Someday and inherited fields (ADR 019, ADR 020): how tasks enter and leave views
// through their fields, how branches follow their parent, and how new tasks are placed.
import { compileFilter, parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrateInboxFlag, migrateInheritedFields } from '../migrations';
import { getTask, loadSchema, withTasksView } from '../query';
import { getSetting } from '../settings';
import { inTx, setPropertyTx } from '../tasks';
import { addMockProperties, createTestCore, type TestCore } from '../testing';
import { applyChangesTx, blankTaskRow, builtinViewId, ensureBuiltinViews, getView, planViewRules, type View } from '../views';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent, UiActions } from './registry';
import { UndoStack } from './undo';

let t: TestCore;
let ctx: CommandContext;
let events: CommandEvent[];
const registry = createDefaultRegistry();
const ui = new Proxy({}, { get: () => () => undefined }) as UiActions;

beforeEach(async () => {
  t = createTestCore();
  await ensureBuiltinViews(t.ctx);
  events = [];
  ctx = { core: t.ctx, undo: new UndoStack(), selection: [], editing: false, ui, schema: () => loadSchema(t.ctx), notify: (e) => void events.push(e) };
});

function parseText(text: string) {
  const r = parseFilter(text, { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
}
const run = (id: string, args?: unknown, over: Partial<CommandContext> = {}) => registry.run(id, { ...ctx, ...over }, args);
const view = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));
const get = async (id: string) => (await getTask(t.ctx, await t.schema(), id))!;
const lastCreated = () => events.filter((e) => e.type === 'created').at(-1) as Extract<CommandEvent, { type: 'created' }>;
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
  const schema = await loadSchema(t.ctx);
  const c = compileFilter((await view(key)).filter, schema.compile);
  const rows = await t.storage.query<{ id: string }>({ sql: `${withTasksView(t.ctx, schema)} SELECT id FROM tasks_v WHERE ${c.sql}`, params: c.params });
  return new Set(rows.map((r) => r.id));
};
const inInbox = async (id: string) => (await members('inbox')).has(id);

describe('inherited fields', () => {
  it('[DATA-28] [CMD-19] a subtask created in the Inbox inherits the parent’s inbox instead of setting its own', async () => {
    const parent = await newIn('inbox', 'Plan the trip');
    const child = await subtask('inbox', parent, 'Book flights');
    expect(await get(parent)).toMatchObject({ inbox: 1, inbox__own: 1 });
    expect(await get(child)).toMatchObject({ parent_id: parent, inbox: 1, inbox__own: null, inbox__from: parent });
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
    expect(await get(child)).toMatchObject({ someday: 1, due_date: '2026-10-10', deadline: '2026-10-20', do_date: null, deadline__own: null, deadline__from: parent });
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
    await run('property.update', { key: 'energy', edit: { inherited: true } });
    schema = await t.schema();
    expect((await get(child)).energy).toBe(schema.properties.find((p) => p.key === 'energy')!.options[0]!.id);
    await run('settings.setInherited', { field: 'deadline', inherited: false });
    expect((await get(child)).deadline).toBeNull();
  });

  it('[INV-26] clearing an inherited field in a drop makes it inherit again', async () => {
    const parent = await t.task({ title: 'Parent', someday: true });
    const child = await t.task({ title: 'Child', parentId: parent, someday: false });
    expect(await get(child)).toMatchObject({ someday: 0, someday__own: 0 });
    const schema = await t.schema();
    await inTx(t.ctx, (tx) => applyChangesTx(tx, t.ctx, schema, child, [{ field: 'someday', action: 'clear' }]));
    expect(await get(child)).toMatchObject({ someday: 1, someday__own: null, someday__from: parent });
  });
});

describe('leaving the Inbox through fields', () => {
  it('[VIEW-12] a do date, a tag or Someday takes a task out; removing them brings it back; E files it for good', async () => {
    const a = await newIn('inbox', 'a');
    const b = await newIn('inbox', 'b');
    const c = await newIn('inbox', 'c');
    const d = await newIn('inbox', 'd');
    await run('task.setDoDate', { date: '2026-09-30' }, { selection: [a] });
    await run('task.setTags', { tags: ['work'] }, { selection: [b] });
    await run('task.moveTo', { view: (await view('someday')).id }, { selection: [c] });
    await run('task.markProcessed', undefined, { selection: [d] });
    for (const id of [a, b, c, d]) expect(await inInbox(id)).toBe(false);
    expect((await members('anytime')).has(b)).toBe(true); // tagged, still undated
    await run('task.setTags', { tags: [] }, { selection: [b] });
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
    expect(await get(child)).toMatchObject({ parent_id: null, inbox__own: 1 }); // inherited yes became its own
    expect(await inInbox(child)).toBe(true);
  });

  it('[VIEW-13] tasks created outside a view are in the Inbox; subtasks inherit', async () => {
    const top = await newIn(null, 'A thought');
    expect(await inInbox(top)).toBe(true);
    await run('task.newSubtask', { title: 'Detail' }, { selection: [top] });
    expect(await get(lastCreated().id)).toMatchObject({ inbox: 1, inbox__own: null });
  });

  it('[CMD-18] Mark processed is E', () => {
    expect(registry.all().find((c) => c.id === 'task.markProcessed')?.keys).toEqual([{ keys: 'E', when: expect.any(Function) }]);
  });

  it('[CMD-19] a subtask created in Today gets today’s do date and keeps its parent', async () => {
    const parent = await newIn('today', 'Parent');
    const child = await subtask('today', parent, 'Child');
    expect(await get(child)).toMatchObject({ parent_id: parent, do_date: '2026-09-27' });
  });

  it('[CMD-20] a new task in a view that can’t hold tasks goes to the Inbox, and says so', async () => {
    const byTitle: View = { ...(await view('anytime')), id: 'custom', name: 'Mentions the bank', filter: parseText('open & title contains "bank"'), drop_rules: [], is_builtin: false };
    await run('task.new', { title: 'Call the plumber' }, { view: byTitle });
    expect(await inInbox(lastCreated().id)).toBe(true);
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks');
    expect(await get(await newIn('logbook', 'Done already'))).toMatchObject({ status: 'done' }); // the Logbook holds tasks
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
    expect(plan).toEqual({ ok: true, alreadyMatches: false, changes: [{ field: 'status', action: 'set', value: 'open' }, { field: 'do_date', action: 'set', value: '2026-09-27' }] });
  });
});

describe('migrations', () => {
  it('[DATA-29] flags what the old Inbox showed, updates unedited built-in views, and runs once', async () => {
    const old = (key: string, filter: string) => t.storage.mutate([{
      type: 'update', table: 'view', id: builtinViewId(t.ctx, key), values: { filter: JSON.stringify(parseText(filter)), drop_rules: '[]' },
    }]);
    await old('inbox', 'open & no parent & no do & no tags & child_count = 0');
    await old('today', 'open & do <= today');
    await t.storage.mutate([{ type: 'update', table: 'view', id: builtinViewId(t.ctx, 'anytime'), values: { name: 'My anytime', filter: JSON.stringify(parseText('open')) } }]);
    const loose = await t.task({ title: 'Loose' });
    const project = await t.task({ title: 'Project' });
    await t.task({ title: 'Step', parentId: project });
    expect(await migrateInboxFlag(t.ctx)).toBe(true);
    expect([(await get(loose)).inbox__own, (await get(project)).inbox__own]).toEqual([1, null]);
    expect((await view('inbox')).filter).toEqual(parseText('open & inbox & no do & no tags & !someday'));
    expect((await view('anytime')).filter).toEqual(parseText('open')); // edited by the user: left alone
    expect(await migrateInboxFlag(t.ctx)).toBe(false);
  });

  it('[DATA-32] ADR 020: flags inherit, #someday becomes someday, ADR 019’s views move on, and it runs once', async () => {
    const v019 = (key: string, filter: string, drop_rules = '[]') => t.storage.mutate([{
      type: 'update', table: 'view', id: builtinViewId(t.ctx, key), values: { filter: JSON.stringify(parseText(filter)), drop_rules },
    }]);
    await v019('inbox', 'open & inbox');
    await v019('anytime', 'open & no do & !#someday & !inbox');
    const parent = await t.task({ title: 'Parent', inbox: true });
    const child = await t.task({ title: 'Child', parentId: parent, inbox: true }); // flagged under ADR 019
    const processed = await t.task({ title: 'Processed', parentId: parent, inbox: false });
    const parked = await t.task({ title: 'Parked', tags: ['someday', 'home'] });

    expect(await migrateInheritedFields(t.ctx)).toBe(true);
    expect(await get(child)).toMatchObject({ inbox__own: null, inbox: 1 });
    expect(await get(processed)).toMatchObject({ inbox__own: null, inbox: 1 }); // it follows its branch now
    expect(await get(parked)).toMatchObject({ someday: 1, tags: ['home'] });
    expect((await view('inbox')).filter).toEqual(parseText('open & inbox & no do & no tags & !someday'));
    expect((await view('anytime')).filter).toEqual(parseText('open & no do & !someday'));
    expect(await getSetting(t.ctx, 'migration.inherited_fields')).toBeTruthy();
    expect(await migrateInheritedFields(t.ctx)).toBe(false);
  });
});
