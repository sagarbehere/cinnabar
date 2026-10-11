// Creating a task as an operation, with no command and no UI (ADR 077 unit a): what the agent's
// create_task (Phase 4) and the app's New task commands both call.
import { parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import { inTx } from '../tasks';
import { createTestCore, readTask, type TestCore } from '../testing';
import { builtinViewId, createViewTx, ensureBuiltinViews } from '../views';
import { createTask, type CreateTask, type CreatedTask } from './tasks';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await ensureBuiltinViews(t.ctx);
});

const create = async (input: CreateTask) => {
  const s = await t.schema();
  let made: CreatedTask | undefined;
  await inTx(t.ctx, async (tx) => void (made = await createTask(tx, t.ctx, s, input)));
  return made as CreatedTask;
};
/** A view no task can be added to: it filters on title text ([DROP-07]). */
const byTitle = async () => {
  const r = parseFilter('open & title contains "bank"', { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  const s = await t.schema();
  let id = '';
  await inTx(t.ctx, async (tx) => void (id = await createViewTx(tx, t.ctx, s, { name: 'Mentions the bank', filter: r.filter })));
  return id;
};
const ownInbox = async (id: string) => (await readTask(t, id)).inbox__own;

describe('createTask (ADR 077)', () => {
  it('[VIEW-13] [AGENT-10] a top-level task outside a view goes to the Inbox, unless told inbox: false', async () => {
    const plain = await create({ title: 'Call mum' });
    expect(await ownInbox(plain.id)).toBe(true);
    expect(plain.inboxInstead).toBe(false);
    expect(await ownInbox((await create({ title: 'Filed', inbox: false })).id)).toBe(false);
  });

  it('[VIEW-13] [AGENT-10] a subtask inherits from its parent: no own Inbox', async () => {
    const parent = await create({ title: 'Plan trip' });
    const child = await create({ title: 'Book flights', parentId: parent.id });
    expect(await ownInbox(child.id)).toBeNull();
    expect((await readTask(t, child.id)).inbox).toBe(true);
  });

  it('[CMD-10] in a view that can take tasks, its add rules fill the task in', async () => {
    const made = await create({ title: 'Today’s', viewId: builtinViewId(t.ctx, 'today') });
    expect(await readTask(t, made.id)).toMatchObject({ do_date: '2026-09-27' });
    expect(made.changes).toContainEqual({ field: 'do_date', action: 'set', value: '2026-09-27' });
  });

  it('[CMD-20] in a view that can’t hold tasks, a top-level task goes to the Inbox and says so; a subtask just keeps its parent', async () => {
    const view = await byTitle();
    const top = await create({ title: 'Call the plumber', viewId: view });
    expect([await ownInbox(top.id), top.inboxInstead]).toEqual([true, true]);
    const sub = await create({ title: 'Find a number', parentId: top.id, viewId: view });
    expect([(await readTask(t, sub.id)).parent_id, sub.inboxInstead]).toEqual([top.id, false]);
  });

  it('[CMD-22] [CMD-20] a top-level task created below another in such a view goes to the Inbox too (N used to skip it)', async () => {
    const view = await byTitle();
    const first = await create({ title: 'First' });
    const below = await create({ title: 'Below', parentId: null, position: { after: first.id }, keepParent: true, viewId: view });
    expect([await ownInbox(below.id), below.inboxInstead]).toEqual([true, true]);
  });

  it('[CMD-19] a subtask created in a view gets its rules but keeps its parent', async () => {
    const parent = await create({ title: 'Parent' });
    const child = await create({ title: 'Child', parentId: parent.id, position: 'first', viewId: builtinViewId(t.ctx, 'today') });
    expect(await readTask(t, child.id)).toMatchObject({ parent_id: parent.id, do_date: '2026-09-27' });
  });
});
