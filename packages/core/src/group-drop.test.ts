import { beforeEach, describe, expect, it } from 'vitest';
import { addMockProperties, commandContext, createTestCore, liveTasks, optionId, type TestCore } from './testing';
import type { QuickValues } from './quick-entry';
import { newTaskPlace } from './into-view';
import { asChanged } from './changed';
import { createDefaultRegistry } from './commands/defaults';
import { createView, updateView } from './operations/views';
import { updateProperty } from './operations/properties';
import { getView, type View } from './views';
import { getTask, type Schema } from './query';
import { inTx } from './tx';
import { groupDropOf, groupDropText } from './group-drop';

// [VIEW-18] [TREE-06] ADR 212 decision 4: in a view grouped by a choice property, a drop into another group's rows sets the
// dropped tasks' own value to that group's ("No value": cleared), in the move's one step.

const registry = createDefaultRegistry();
let t: TestCore;
let s: Schema;
let byPriority: View;
const p = (label: string) => optionId(s, 'priority', label);

beforeEach(async () => {
  t = createTestCore();
  await addMockProperties(t);
  s = await t.schema();
  let id = '';
  await inTx(t.ctx, async (tx) => void (id = await createView(tx, t.ctx, s, { pinned: true, name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: s.properties.find((x) => x.key === 'priority')!.key } })));
  byPriority = await getView(t.ctx, id);
});

const priorityOf = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.priority ?? null;
const ownPriority = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.priority__own ?? null;

async function drop(ids: string[], targetId: string, placement: 'before' | 'after' | 'inside', group: string | undefined, view: View = byPriority) {
  const { ctx } = commandContext(t, { view });
  await registry.run('task.dropOnTask', ctx, { taskIds: ids, targetId, placement, ...(group === undefined ? {} : { group }) });
  return ctx;
}

describe('a drop into a choice property’s group', () => {
  it('[TREE-06] [VIEW-18] sets the task’s own value to the group’s, one step with the move, its toast the change; Undo puts both back', async () => {
    const a = await t.task({ title: 'A', props: { priority: p('P1') } });
    const b = await t.task({ title: 'B', props: { priority: p('P2') } });
    const ctx = await drop([a], b, 'after', p('P2'));
    expect(await priorityOf(a)).toBe(p('P2'));
    expect(ctx.undo.nextUndo).toBe('Priority → P2');
    await ctx.undo.undo(t.ctx); // [DROP-10] one step
    expect(await priorityOf(a)).toBe(p('P1'));
  });

  it('[TREE-06] into “No value” clears its own value; within its own group, or with no group, no value changes and the step is a Move', async () => {
    const a = await t.task({ title: 'A', props: { priority: p('P1') } });
    const b = await t.task({ title: 'B' });
    expect((await drop([a], b, 'after', '')).undo.nextUndo).toBe('Priority cleared');
    expect(await priorityOf(a)).toBeNull();
    const c = await t.task({ title: 'C', props: { priority: p('P3') } });
    const d = await t.task({ title: 'D', props: { priority: p('P3') } });
    expect((await drop([c], d, 'after', p('P3'))).undo.nextUndo).toBe('Move');
    expect((await drop([c], d, 'before', undefined)).undo.nextUndo).toBe('Move');
    expect(await priorityOf(c)).toBe(p('P3'));
  });

  it('[TREE-06] [DROP-11] several dropped together each take the value; a task moved under another parent gets its own, so it stays in the group', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const parent = await t.task({ title: 'Parent', props: { priority: p('P1') } });
    const inherits = await t.task({ title: 'Inherits P1', parentId: parent });
    const x = await t.task({ title: 'X', props: { priority: p('P3') } });
    const y = await t.task({ title: 'Y' });
    // dropped inside Parent, in the P2 group: it would inherit P1 there, so it holds P2 itself
    await drop([x, y], parent, 'inside', p('P2'));
    expect([await priorityOf(x), await priorityOf(y)]).toEqual([p('P2'), p('P2')]);
    // a task that inherits P2 is moved within P2's rows under a P1 parent: its own P2 keeps it there
    const other = await t.task({ title: 'Other', props: { priority: p('P2') } });
    const child = await t.task({ title: 'Child', parentId: other });
    expect(await priorityOf(child)).toBe(p('P2'));
    await drop([child], inherits, 'after', p('P2'));
    expect([await ownPriority(child), await priorityOf(child)]).toEqual([p('P2'), p('P2')]);
  });

  it('[VIEW-18] reads the group against the view: none in a date-grouped or ungrouped view, or for an option the property no longer has', async () => {
    const upcoming = { group_by: { by: 'field', field: 'do_date' } };
    expect(groupDropOf(s, upcoming, '2026-09-28')).toBeUndefined();
    expect(groupDropOf(s, { group_by: null }, p('P1'))).toBeUndefined();
    expect(groupDropOf(s, undefined, p('P1'))).toBeUndefined();
    expect(groupDropOf(s, byPriority, 'o-gone')).toBeUndefined();
    expect(groupDropOf(s, byPriority, '')?.value).toBeNull();
    const into = groupDropOf(s, byPriority, p('P1'));
    expect(into && groupDropText(into)).toBe('Priority → P1');
  });
});

describe('a new task made in a choice property’s group (ADR 212 decision 5)', () => {
  const make = async (id: 'task.new' | 'task.newBelow' | 'task.newSubtask', args: { title: string; group?: string; values?: QuickValues }, selection: string[] = []) => {
    const { ctx } = commandContext(t, { view: byPriority, selection });
    await registry.run(id, ctx, args);
    return (await liveTasks(t)).find((r) => r.title === args.title)!.id;
  };

  it('[CMD-29] [VIEW-18] takes the group its entry row is drawn in; “No value”, none; a value typed with the title wins', async () => {
    const b = await t.task({ title: 'B', props: { priority: p('P2') } });
    expect(await priorityOf(await make('task.newBelow', { title: 'Below B', group: p('P2') }, [b]))).toBe(p('P2'));
    expect(await priorityOf(await make('task.new', { title: 'Top', group: '' }))).toBeNull();
    const typed = await make('task.new', { title: 'Typed P1', group: p('P2'), values: { tags: [], props: { priority: p('P1') } } });
    expect(await priorityOf(typed)).toBe(p('P1'));
  });

  it('[CMD-29] a subtask that would inherit the group’s option anyway gets no value of its own, so it keeps following its parent', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const parent = await t.task({ title: 'Parent', props: { priority: p('P2') } });
    const sub = await make('task.newSubtask', { title: 'Sub', group: p('P2') }, [parent]);
    expect([await priorityOf(sub), await ownPriority(sub)]).toEqual([p('P2'), null]);
  });

  it('[CMD-29] [VIEW-18] a new top-level task’s entry row is drawn in the group the view’s rules give it, “No value” without one', async () => {
    expect(await newTaskPlace(t.ctx, await t.schema(), byPriority)).toEqual({ parent: null, group: '' });
    const s2 = await t.schema();
    await inTx(t.ctx, (tx) => updateView(tx, t.ctx, s2, { id: byPriority.id, view: asChanged({ drop_rules: [{ field: 'priority', action: 'set', value: p('P1') }] }) }));
    expect(await newTaskPlace(t.ctx, await t.schema(), await getView(t.ctx, byPriority.id))).toEqual({ parent: null, group: p('P1') });
  });
});

