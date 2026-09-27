// The Inbox flag (ADR 019): how tasks enter and leave it, and how new tasks are placed.
import { beforeEach, describe, expect, it } from 'vitest';
import { migrateInboxFlag } from '../migrations';
import { getTask, loadSchema } from '../query';
import { getSetting } from '../settings';
import { inTx } from '../tasks';
import { createTestCore, type TestCore } from '../testing';
import { builtinViewId, ensureBuiltinViews, getView, planViewRules, blankTaskRow, type View } from '../views';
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

const run = (id: string, args?: unknown, over: Partial<CommandContext> = {}) => registry.run(id, { ...ctx, ...over }, args);
const view = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));
const get = async (id: string) => (await getTask(t.ctx, await t.schema(), id))!;
const inbox = async (id: string) => (await get(id)).inbox === 1;
const lastCreated = () => (events.filter((e) => e.type === 'created').at(-1) as Extract<CommandEvent, { type: 'created' }>);
const newIn = async (key: string | null, title: string) => {
  await run('task.new', { title }, key ? { view: await view(key) } : {});
  return lastCreated().id;
};

describe('the Inbox flag', () => {
  it('[DATA-28] a task created in the Inbox is flagged, and its subtasks created there too', async () => {
    const inboxView = await view('inbox');
    const parent = await newIn('inbox', 'Plan the trip');
    expect(await inbox(parent)).toBe(true);
    await run('task.newSubtask', { title: 'Book flights' }, { view: inboxView, selection: [parent] });
    const child = lastCreated().id;
    expect(await get(child)).toMatchObject({ parent_id: parent, inbox: 1 }); // [CMD-19] the parent is kept
  });

  it('[VIEW-13] a task created outside any view is flagged', async () => {
    expect(await inbox(await newIn(null, 'A thought'))).toBe(true);
    expect(await inbox(await newIn('anytime', 'Filed already'))).toBe(false);
  });

  it('[VIEW-12] processing: a do date, a tag, a drop on another view, a move under a filed task, or Mark processed', async () => {
    const ids: string[] = [];
    for (const x of ['a', 'b', 'c', 'd', 'e']) ids.push(await newIn('inbox', x));
    const [a, b, c, d, e] = ids;
    const project = await newIn('anytime', 'Project');
    await run('task.setDoDate', { date: '2026-09-30' }, { selection: [a!] });
    await run('task.setTags', { tags: ['work'] }, { selection: [b!] });
    await run('task.moveTo', { view: (await view('someday')).id }, { selection: [c!] });
    await run('task.moveTo', { task: project }, { selection: [d!] });
    await run('task.markProcessed', undefined, { selection: [e!] });
    for (const id of [a, b, c, d, e]) expect(await inbox(id!)).toBe(false);
    // One undo reverts the processing with the change.
    await ctx.undo.undo(t.storage);
    expect(await inbox(e!)).toBe(true);
    // A due date or a deadline doesn't process it.
    const f = await newIn('inbox', 'f');
    await run('task.setDueDate', { date: '2026-09-30' }, { selection: [f] });
    expect(await inbox(f)).toBe(true);
  });

  it('[VIEW-12] moving among Inbox tasks, or to the top level, and completing keep the flag', async () => {
    const a = await newIn('inbox', 'a');
    const b = await newIn('inbox', 'b');
    await run('task.moveTo', { task: a }, { selection: [b] });
    expect(await inbox(b)).toBe(true);
    await run('task.moveTo', { task: null }, { selection: [b] });
    expect(await inbox(b)).toBe(true);
    await run('task.toggleComplete', undefined, { selection: [b] });
    expect(await get(b)).toMatchObject({ status: 'done', inbox: 1 });
  });

  it('[VIEW-12] processing a parent clears its whole subtree; a drop on a matching view still processes', async () => {
    const inboxView = await view('inbox');
    const parent = await newIn('inbox', 'Parent');
    await run('task.newSubtask', { title: 'Child' }, { view: inboxView, selection: [parent] });
    const child = lastCreated().id;
    await run('task.moveTo', { view: (await view('anytime')).id }, { selection: [parent] });
    expect([await inbox(parent), await inbox(child)]).toEqual([false, false]);
  });

  it('[VIEW-14] processing a subtask on its own leaves its parent in the Inbox', async () => {
    const inboxView = await view('inbox');
    const parent = await newIn('inbox', 'Parent');
    await run('task.newSubtask', { title: 'Child' }, { view: inboxView, selection: [parent] });
    const child = lastCreated().id;
    await run('task.moveTo', { view: (await view('today')).id }, { selection: [child] });
    expect([await inbox(parent), await inbox(child)]).toEqual([true, false]);
    expect((await get(child)).do_date).toBe('2026-09-27');
  });

  it('[CMD-18] Mark processed is E and clears the selection with subtasks', () => {
    expect(registry.all().find((c) => c.id === 'task.markProcessed')?.keys).toEqual([{ keys: 'E', when: expect.any(Function) }]);
  });

  it('[CMD-19] a subtask created in Today gets today’s do date and keeps its parent', async () => {
    const parent = await newIn('today', 'Parent');
    await run('task.newSubtask', { title: 'Child' }, { view: await view('today'), selection: [parent] });
    expect(await get(lastCreated().id)).toMatchObject({ parent_id: parent, do_date: '2026-09-27', inbox: 0 }); // tasks_v reports unset as 0
  });

  it('[CMD-20] a new task in a view that can’t hold tasks goes to the Inbox, and says so', async () => {
    const byTitle: View = { ...(await view('anytime')), id: 'custom', name: 'Mentions the bank', filter: parseText('open & title contains "bank"'), drop_rules: [], is_builtin: false };
    await run('task.new', { title: 'Call the plumber' }, { view: byTitle });
    expect(await get(lastCreated().id)).toMatchObject({ status: 'open', inbox: 1 });
    expect(lastCreated().note).toBe('Added to Inbox: Mentions the bank can’t hold new tasks');
    // The Logbook can hold tasks (its rule completes them), so nothing is redirected there.
    expect(await get(await newIn('logbook', 'Done already'))).toMatchObject({ status: 'done', inbox: 0 });
  });

  it('[DROP-03] Today: the explicit do → today settles the "any", and status → open is still inferred', async () => {
    const schema = await t.schema();
    const today = await view('today');
    const plan = planViewRules(schema, today, { ...blankTaskRow(t.ctx), status: 'done' }, false);
    expect(plan).toEqual({ ok: true, alreadyMatches: false, changes: [{ field: 'status', action: 'set', value: 'open' }, { field: 'do_date', action: 'set', value: '2026-09-27' }] });
  });
});

describe('migration', () => {
  it('[DATA-29] flags what the old Inbox showed, updates unedited built-in views, and runs once', async () => {
    // A database from before ADR 019: old built-in definitions, no flags.
    const old = (key: string, filter: string) => t.storage.mutate([{
      type: 'update', table: 'view', id: builtinViewId(t.ctx, key),
      values: { filter: JSON.stringify(parseText(filter)), drop_rules: '[]' },
    }]);
    await old('inbox', 'open & no parent & no do & no tags & child_count = 0');
    await old('today', 'open & do <= today');
    await t.storage.mutate([{ type: 'update', table: 'view', id: builtinViewId(t.ctx, 'anytime'), values: { name: 'My anytime', filter: JSON.stringify(parseText('open')) } }]);
    const loose = await t.task({ title: 'Loose' });
    const project = await t.task({ title: 'Project' });
    await t.task({ title: 'Step', parentId: project });
    const dated = await t.task({ title: 'Dated', do_date: '2026-10-01' });

    expect(await migrateInboxFlag(t.ctx)).toBe(true);
    expect([await inbox(loose), await inbox(project), await inbox(dated)]).toEqual([true, false, false]);
    const v = (key: string) => view(key) as Promise<View>;
    expect((await v('inbox')).filter).toEqual(parseText('open & inbox'));
    expect((await v('today')).drop_rules).toEqual([{ field: 'do_date', action: 'set', value: { rel: 'today' } }]);
    expect((await v('anytime')).filter).toEqual(parseText('open')); // edited by the user: left alone
    expect(await getSetting(t.ctx, 'migration.inbox_flag')).toBeTruthy();

    await inTx(t.ctx, (tx) => tx.update('task', loose, { inbox: 0 }));
    expect(await migrateInboxFlag(t.ctx)).toBe(false); // once per account
    expect(await inbox(loose)).toBe(false);
  });
});

import { parseFilter } from '@cmtodo/filter';
function parseText(text: string) {
  const r = parseFilter(text, { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
}
