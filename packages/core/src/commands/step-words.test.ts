import { beforeEach, describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { addMockProperties, byPriorityView, commandContext, createTestCore, optionId, type TestCore } from '../testing';
import type { Schema } from '../query';
import type { View } from '../views';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';

// ADR 229: a change reads the same before, after, and whichever way it was made. Each step's words come from what it
// wrote (`stepChangesText`), so these drive the commands and read the step they recorded, or the event they sent.

const registry = createDefaultRegistry();
let t: TestCore;
let s: Schema;
let byPriority: View;
const p = (label: string) => optionId(s, 'priority', label);
const propertyId = (key: string) => s.properties.find((x) => x.key === key)!.id;

beforeEach(async () => {
  t = createTestCore();
  await addMockProperties(t);
  s = await t.schema();
  byPriority = await byPriorityView(t, s);
});

/** Runs a command on `selection` and returns the step it recorded and the events it sent. */
async function run(id: string, args: unknown, over: Partial<CommandContext> = {}) {
  const { ctx } = commandContext(t, over);
  const events: readonly CommandEvent[] = await registry.run(id as never, ctx, args as never);
  return { step: ctx.undo.nextUndo, events };
}

describe('ADR 229: one wording for a change of a task value, from what the step wrote', () => {
  it('[UI-72] P and Set property say the property by its name and the value; several tasks are counted; clearing says cleared', async () => {
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    const set = (ids: string[], value: unknown) =>
      run('task.setProperty', { id: propertyId('priority'), value }, { selection: ids });
    expect((await set([a], p('P1'))).step).toBe('Priority → P1');
    expect((await set([a, b], p('P2'))).step).toBe('2 tasks: Priority → P2');
    expect((await set([a], null)).step).toBe('Priority cleared');
  });

  it('[UI-72] a toggle says which way it went: a tag, a multi-select option', async () => {
    const a = await t.task({ title: 'A', inbox: false }); // a tag would also take it out of the Inbox (ADR 216)
    const tag = () => run('task.setTags', { toggle: 'work' }, { selection: [a] });
    expect((await tag()).step).toBe('+#work');
    expect((await tag()).step).toBe('−#work');
    const option = () =>
      run(
        'task.setProperty',
        { id: propertyId('context'), toggle: optionId(s, 'context', 'Phone') },
        { selection: [a] },
      );
    expect((await option()).step).toBe('Context +Phone');
    expect((await option()).step).toBe('Context −Phone');
  });

  it('[UI-72] a date key says the field by its name and the day; a time alone keeps the command’s words', async () => {
    const a = await t.task({ title: 'A' });
    expect((await run('task.setDueDate', { date: FIXTURE_TODAY }, { selection: [a] })).step).toBe(
      'Due date → Sun 27 Sep',
    );
    expect((await run('task.setDueDate', { time: '17:00' }, { selection: [a] })).step).toBe('Set due date');
    expect((await run('task.setDueDate', { date: null }, { selection: [a] })).step).toBe('Due date cleared');
  });
});

describe('ADR 229: a drop names everything it changed, and says so when it changed nothing', () => {
  const drop = (taskIds: string[], targetId: string, placement: 'before' | 'after' | 'inside', group?: string) =>
    run(
      'task.dropOnTask',
      { taskIds, targetId, placement, ...(group === undefined ? {} : { group }) },
      { view: byPriority },
    );

  it('[TREE-06] into another group under a new parent: the value, then the place', async () => {
    const parent = await t.task({ title: 'Todo app', props: { priority: p('P2') } });
    const a = await t.task({ title: 'A', props: { priority: p('P1') }, inbox: false });
    expect((await drop([a], parent, 'inside', p('P2'))).step).toBe('Priority → P2 · moved under “Todo app”');
  });

  it('[TREE-06] a drop that changes nothing says so, without Undo; one that only reorders says Moved', async () => {
    const a = await t.task({ title: 'A', props: { priority: p('P1') }, inbox: false });
    const b = await t.task({ title: 'B', props: { priority: p('P1') }, inbox: false });
    expect((await drop([b], a, 'before', p('P1'))).step).toBe('Moved');
    const heading = await run('task.dropOnGroup', { taskIds: [a], group: p('P1') }, { view: byPriority });
    expect(heading.step).toBeUndefined();
    expect(heading.events).toContainEqual({ type: 'unchanged', message: 'Already in P1: nothing changed.' });
  });
});

describe('ADR 229 decision 5: a new task is named by where it lands', () => {
  it('[CMD-30] N on a subtask makes a subtask, and says so; at the top level, a task', async () => {
    const parent = await t.task({ title: 'Parent' });
    const child = await t.task({ title: 'Child', parentId: parent });
    expect((await run('task.newBelow', { title: 'Sibling' }, { selection: [child] })).step).toBe(
      'New subtask “Sibling”',
    );
    expect((await run('task.new', { title: 'Top' })).step).toBe('New task “Top”');
  });
});
