import { beforeEach, describe, expect, it } from 'vitest';
import { parseFilter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import {
  addMockProperties,
  byPriorityView,
  commandContext,
  createTestCore,
  optionId,
  runOp,
  type TestCore,
} from '../testing';
import { createProperty, updateProperty } from '../operations/properties';
import { createView } from '../operations/views';
import { inTx } from '../tx';
import type { Schema } from '../query';
import type { View } from '../views';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';
import { dropPreviewText, toastFor } from './toasts';
import { toastWordsFor } from './toast-words';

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
  it('[PROP-27] a date property’s day is worded as a built-in date’s; with a time, the command’s own words', async () => {
    await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    s = await t.schema();
    const a = await t.task({ title: 'A' });
    const set = (value: unknown) => run('task.setProperty', { id: propertyId('review'), value }, { selection: [a] });
    expect((await set(FIXTURE_TODAY)).step).toBe('Review → Sun 27 Sep');
    expect((await set({ dateEdit: { date: FIXTURE_TODAY, time: '17:00' } })).step).toBe('Set Review');
  });

  it('[CMD-11] [CMD-12] M onto a task, and Indent, say the move as a drag there does', async () => {
    const plan = await t.task({ title: 'Plan trip', inbox: false });
    const a = await t.task({ title: 'A', inbox: false });
    expect((await run('task.moveTo', { task: plan }, { selection: [a] })).step).toBe('Moved under “Plan trip”');
    const b = await t.task({ title: 'B', inbox: false });
    expect((await run('task.indent', undefined, { selection: [b] })).step).toMatch(/^Moved under “/);
    expect((await run('task.moveUp', undefined, { selection: [b], view: byPriority })).step).toBe('Moved'); // a reorder, as a drag's
  });

  it('[DROP-09] a drop on a view: its toast and its undo say the same words', async () => {
    const parsed = parseFilter('due = today', s.filter);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const { filter } = parsed;
    const id = await runOp(t, createView, { pinned: true, name: 'Soon', filter, drop_rules: [] }); // its rule inferred: due → today
    const a = await t.task({ title: 'A' }); // in the Inbox: the drop dates it and takes it out, two changes in one order
    const { step, events } = await run('task.moveTo', { view: id }, { selection: [a] });
    expect(step).toBe('Due date → Sun 27 Sep · out of the Inbox');
    expect(toastFor(events, toastWordsFor({ today: () => FIXTURE_TODAY }, s))?.message).toBe(step);
    const plan = events.find((e) => e.type === 'drop');
    const changes = plan?.type === 'drop' ? plan.results[0]!.changes : [];
    expect(
      dropPreviewText(
        { ok: true, alreadyMatches: false, changes },
        'Soon',
        1,
        toastWordsFor({ today: () => FIXTURE_TODAY }, s),
      ),
    ).toBe(step); // its callout said the same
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

  it('[TREE-06] [PROP-17] a value passed down by the new parent is said too; one still passed down the same isn’t', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const p1 = await t.task({ title: 'P1 parent', props: { priority: p('P1') }, inbox: false });
    const p2 = await t.task({ title: 'P2 parent', props: { priority: p('P2') }, inbox: false });
    const kid = await t.task({ title: 'Kid', parentId: p1 });
    expect((await drop([kid], p2, 'inside', p('P2'))).step).toBe('Priority → P2 · moved under “P2 parent”');
    const sib = await t.task({ title: 'Sib', parentId: p2 });
    // into "No value" under its P2 parent: nothing can hold it there, it keeps P2, so only the place is said
    expect((await drop([kid], sib, 'after', '')).step).toBe('Moved');
  });

  it('[TREE-06] a drop to where a task already is writes nothing, whichever side of the gap it names', async () => {
    const a = await t.task({ title: 'A', props: { priority: p('P1') }, inbox: false });
    const b = await t.task({ title: 'B', props: { priority: p('P1') }, inbox: false });
    const c = await t.task({ title: 'C', props: { priority: p('P1') }, inbox: false });
    for (const [target, placement] of [
      [a, 'after'],
      [c, 'before'],
    ] as const) {
      const r = await drop([b], target, placement, p('P1'));
      expect(r.step).toBeUndefined();
      expect(r.events).toContainEqual({ type: 'unchanged', message: 'Already there: nothing changed.' });
    }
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
