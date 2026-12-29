import { beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseFilter } from '@cinnabar/filter';
import {
  addMockProperties,
  byPriorityView,
  commandContext,
  createTestCore,
  liveTasks,
  optionId,
  writtenElsewhere,
  type TestCore,
} from './testing';
import type { QuickValues } from './quick-entry';
import { newTaskPlace } from './new-task-in-view';
import { passedDown } from './passed-down';
import { asChanged } from './changed';
import { createDefaultRegistry } from './commands/defaults';
import { createView, updateView } from './operations/views';
import { updateProperty } from './operations/properties';
import { getView, type View } from './views';
import { getTask, type Schema } from './query';
import { inTx } from './tx';
import { groupDropOf, groupValueAfter } from './group-drop';
import { newTaskInputAt, previewNewTaskGroup, type NewTaskAt } from './typed-tasks';

// [VIEW-18] [TREE-06] ADR 212 decision 4: in a view grouped by a choice property, a drop into another group's rows sets the
// dropped tasks' own value to that group's ("No value": cleared), in the move's one step.

const registry = createDefaultRegistry();
const TZ = 'UTC';
let t: TestCore;
let s: Schema;
let byPriority: View;
const p = (label: string) => optionId(s, 'priority', label);

beforeEach(async () => {
  t = createTestCore();
  await addMockProperties(t);
  s = await t.schema();
  byPriority = await byPriorityView(t, s);
});

const priorityOf = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.priority ?? null;
const ownPriority = async (id: string) => (await getTask(t.ctx, await t.schema(), id))?.priority__own ?? null;

async function drop(
  ids: string[],
  targetId: string,
  placement: 'before' | 'after' | 'inside',
  group: string | undefined,
  view: View = byPriority,
) {
  const { ctx } = commandContext(t, { view });
  await registry.run('task.dropOnTask', ctx, {
    taskIds: ids,
    targetId,
    placement,
    ...(group === undefined ? {} : { group }),
  });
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

  it('[TREE-06] into “No value” clears its own value; within its own group, or with no group, no value changes and the step says Moved (ADR 229)', async () => {
    const a = await t.task({ title: 'A', props: { priority: p('P1') } });
    const b = await t.task({ title: 'B' });
    expect((await drop([a], b, 'after', '')).undo.nextUndo).toBe('Priority cleared');
    expect(await priorityOf(a)).toBeNull();
    const c = await t.task({ title: 'C', props: { priority: p('P3') } });
    const d = await t.task({ title: 'D', props: { priority: p('P3') } });
    expect((await drop([c], d, 'after', p('P3'))).undo.nextUndo).toBe('Moved'); // ADR 229: a reorder alone
    expect((await drop([c], d, 'before', undefined)).undo.nextUndo).toBe('Moved');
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

  it('[TREE-06] review F3 of 9f0b8a6: decided from the value after the move; a drop that changes no value names only the place', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    // an own P2 moved under another P2 parent, within P2: nothing written
    const p2a = await t.task({ title: 'P2 a', props: { priority: p('P2') } });
    const p2b = await t.task({ title: 'P2 b', props: { priority: p('P2') } });
    const own = await t.task({ title: 'Own P2', props: { priority: p('P2') } });
    // ADR 229 decision 2: no value changed, so only the place (its Inbox now its parent's: part of the move)
    expect((await drop([own], p2a, 'inside', p('P2'))).undo.nextUndo).toBe('Moved under “P2 a”');
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    // inheriting P2, moved under another P2 parent: no own value, so it keeps following its parent
    const follows = await t.task({ title: 'Follows', parentId: p2a });
    expect((await drop([follows], p2b, 'inside', p('P2'))).undo.nextUndo).toBe('Moved under “P2 b”');
    expect([await priorityOf(follows), await ownPriority(follows)]).toEqual([p('P2'), null]);
    // inheriting P1, dropped into “No value” under the same parent: nothing can hold it there; nothing written
    const p1 = await t.task({ title: 'P1 parent', props: { priority: p('P1') } });
    const kid = await t.task({ title: 'Kid', parentId: p1 });
    const sib = await t.task({ title: 'Sib', parentId: p1 });
    expect((await drop([kid], sib, 'after', '')).undo.nextUndo).toBe('Moved');
    expect(await priorityOf(kid)).toBe(p('P1'));
  });

  it('[TREE-06] [DROP-11] review F3 of fe2f84b: a task dropped with its parent reads the parent’s value after the drop', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const { ctx } = commandContext(t, { view: byPriority });
    // a P1 parent and its child, which only inherits, onto P2: the parent takes P2, the child keeps following it
    const parent = await t.task({ title: 'Parent', props: { priority: p('P1') } });
    const child = await t.task({ title: 'Child', parentId: parent });
    await registry.run('task.dropOnGroup', ctx, { taskIds: [parent, child], group: p('P2') });
    expect([await priorityOf(child), await ownPriority(child)]).toEqual([p('P2'), null]);
    // both with their own P1, onto “No value”: both cleared, so neither stays in P1
    const a = await t.task({ title: 'A', props: { priority: p('P1') } });
    const b = await t.task({ title: 'B', parentId: a, props: { priority: p('P1') } });
    await registry.run('task.dropOnGroup', ctx, { taskIds: [a, b], group: '' });
    expect([await priorityOf(a), await priorityOf(b)]).toEqual([null, null]);
  });

  it('[TREE-06] [DROP-11] B-165: a task dropped with a grandparent, the task between them not, reads what it will inherit through that task after the drop', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    for (const how of ['onGroup', 'onTask'] as const) {
      // a heading's drop and a drop among the group's rows (pattern J)
      const beside = await t.task({ title: `Beside ${how}` }); // the row a drop among the group's rows lands after
      const run = async (ids: string[], group: string) => {
        if (how === 'onGroup')
          await registry.run('task.dropOnGroup', commandContext(t, { view: byPriority }).ctx, { taskIds: ids, group });
        else await drop(ids, beside, 'after', group);
      };
      // G with its own P1, M only inheriting it (not dropped), C only inheriting through M: onto P2, C keeps following M
      const g = await t.task({ title: `G ${how}`, props: { priority: p('P1') } });
      const m = await t.task({ title: `M ${how}`, parentId: g });
      const c = await t.task({ title: `C ${how}`, parentId: m });
      await run([g, c], p('P2'));
      expect([await priorityOf(c), await ownPriority(c)]).toEqual([p('P2'), null]);
      // G and C each with their own P1, M between, onto "No value": both cleared, so C leaves P1 too
      const g2 = await t.task({ title: `G2 ${how}`, props: { priority: p('P1') } });
      const m2 = await t.task({ title: `M2 ${how}`, parentId: g2 });
      const c2 = await t.task({ title: `C2 ${how}`, parentId: m2, props: { priority: p('P1') } });
      await run([g2, c2], '');
      expect([await priorityOf(g2), await priorityOf(c2)]).toEqual([null, null]);
    }
  });

  it('[TREE-06] the owner, 2026-11-20: dropped on a group heading (sorted by fields), only the value changes; the parent stays', async () => {
    const parent = await t.task({ title: 'Parent' });
    const child = await t.task({ title: 'Child', parentId: parent, props: { priority: p('P1') } });
    const { ctx } = commandContext(t, { view: byPriority });
    await registry.run('task.dropOnGroup', ctx, { taskIds: [child], group: p('P3') });
    expect([await priorityOf(child), (await getTask(t.ctx, await t.schema(), child))?.parent_id]).toEqual([
      p('P3'),
      parent,
    ]);
    expect(ctx.undo.nextUndo).toBe('Priority → P3');
    const before = ctx.undo.version;
    await registry.run('task.dropOnGroup', ctx, { taskIds: [child], group: p('P3') }); // already there: no step at all
    expect(ctx.undo.version).toBe(before);
  });

  it('[TREE-06] [TREE-08] R-500: under a parent in a loop sync made, which passes nothing down, a drop into its own option writes it', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const a = await t.task({ title: 'A', props: { priority: p('P1') } });
    const b = await t.task({ title: 'B', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // a loop the repair hasn't fixed yet
    const y = await t.task({ title: 'Y', parentId: a }); // in the loop's branch: it inherits nothing ([TREE-08])
    expect(await priorityOf(y)).toBeNull();
    await registry.run('task.dropOnGroup', commandContext(t, { view: byPriority }).ctx, {
      taskIds: [y],
      group: p('P1'),
    });
    expect([await priorityOf(y), await ownPriority(y)]).toEqual([p('P1'), p('P1')]);
  });

  it('[TREE-06] [DROP-11] [PROP-17] R-500: any drop, with or without ancestors, writes exactly the tasks that wouldn’t be in the group after the move, as tasks_v reads it', async () => {
    const options = ['P1', 'P2', 'P3'];
    const tree = fc.array(fc.record({ parent: fc.nat(), own: fc.constantFrom(null, ...options) }), {
      minLength: 3,
      maxLength: 6,
    });
    const drops = fc.record({
      picks: fc.array(fc.nat(), { minLength: 1, maxLength: 4 }),
      target: fc.nat(),
      placement: fc.constantFrom('before', 'after', 'inside', 'heading'),
      group: fc.constantFrom('', ...options),
      inherited: fc.boolean(),
    });
    await fc.assert(
      fc.asyncProperty(tree, drops, async (nodes, d) => {
        t = createTestCore();
        await addMockProperties(t);
        s = await t.schema();
        const priority = s.properties.find((x) => x.key === 'priority')!;
        if (d.inherited)
          await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
        byPriority = await byPriorityView(t, s);
        const ids: string[] = [];
        const parentOf = new Map<string, string | null>();
        for (const [i, n] of nodes.entries()) {
          // a parent among the tasks made before, or none
          const parent = n.parent % (i + 1) === i ? null : ids[n.parent % (i + 1)]!;
          ids.push(
            await t.task({
              title: `T${i}`,
              ...(parent ? { parentId: parent } : {}),
              ...(n.own ? { props: { priority: p(n.own) } } : {}),
            }),
          );
          parentOf.set(ids[i]!, parent);
        }
        const picked = [...new Set(d.picks.map((i) => ids[i % ids.length]!))];
        const below = (id: string, top: string): boolean =>
          id === top || (parentOf.get(id) ? below(parentOf.get(id)!, top) : false);
        const targets = ids.filter((id) => !picked.some((x) => below(id, x)));
        if (d.placement !== 'heading' && !targets.length) return;
        const group = d.group === '' ? '' : p(d.group);
        const ownBefore = new Map(await Promise.all(picked.map(async (id) => [id, await ownPriority(id)] as const)));
        if (d.placement === 'heading')
          await registry.run('task.dropOnGroup', commandContext(t, { view: byPriority }).ctx, {
            taskIds: picked,
            group,
          });
        else await drop(picked, targets[d.target % targets.length]!, d.placement, group);
        const after = await t.schema();
        for (const id of picked) {
          const task = (await getTask(t.ctx, after, id))!;
          const was = ownBefore.get(id) ?? null;
          const passed = (await passedDown(t.ctx, after, task.parent_id ?? null))[priority.key] ?? null; // tasks_v's, after the drop
          const needed = group === '' ? was !== null && passed === null : (was ?? passed) !== group;
          expect(task.priority__own ?? null, `own value of T${ids.indexOf(id)}`).toBe(needed ? group || null : was);
          if (group !== '') expect(task.priority ?? null, `T${ids.indexOf(id)} in the group`).toBe(group);
        }
      }),
      {
        numRuns: 120,
        examples: [
          [
            // a parent with no own value moved under a P1 task, its child dropped with it into “No value”: the child would inherit P1 after
            [
              { parent: 0, own: 'P1' },
              { parent: 1, own: null },
              { parent: 0, own: null },
              { parent: 0, own: null },
              { parent: 1, own: 'P3' },
            ],
            { picks: [1, 4], target: 0, placement: 'inside', group: '', inherited: true },
          ],
        ],
      },
    );
  });

  it('[VIEW-18] reads the group against the view: a choice’s option, none in an ungrouped view or for an option the property no longer has', async () => {
    expect(groupDropOf(s, { group_by: null }, p('P1'), TZ)).toBeUndefined();
    expect(groupDropOf(s, undefined, p('P1'), TZ)).toBeUndefined();
    expect(groupDropOf(s, byPriority, 'o-gone', TZ)).toBeUndefined();
    expect(groupDropOf(s, byPriority, '', TZ)).toMatchObject({ kind: 'property', value: null });
  });
});

describe('a new task made in a choice property’s group (ADR 212 decision 5)', () => {
  const make = async (
    id: 'task.new' | 'task.newBelow' | 'task.newSubtask',
    args: { title: string; group?: string; values?: QuickValues },
    selection: string[] = [],
  ) => {
    const { ctx } = commandContext(t, { view: byPriority, selection });
    await registry.run(id, ctx, args);
    return (await liveTasks(t)).find((r) => r.title === args.title)!.id;
  };

  it('[CMD-29] [VIEW-18] takes the group its entry row is drawn in; “No value”, none; a value typed with the title wins', async () => {
    const b = await t.task({ title: 'B', props: { priority: p('P2') } });
    expect(await priorityOf(await make('task.newBelow', { title: 'Below B', group: p('P2') }, [b]))).toBe(p('P2'));
    expect(await priorityOf(await make('task.new', { title: 'Top', group: '' }))).toBeNull();
    const typed = await make('task.new', {
      title: 'Typed P1',
      group: p('P2'),
      values: { tags: [], props: { priority: p('P1') } },
    });
    expect(await priorityOf(typed)).toBe(p('P1'));
  });

  it('[CMD-29] a subtask that would inherit the group’s option anyway gets no value of its own, so it keeps following its parent', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const parent = await t.task({ title: 'Parent', props: { priority: p('P2') } });
    const sub = await make('task.newSubtask', { title: 'Sub', group: p('P2') }, [parent]);
    expect([await priorityOf(sub), await ownPriority(sub)]).toEqual([p('P2'), null]);
  });

  it('[CMD-29] review F5 of 9f0b8a6: a new task in a view whose rules put it under a task inherits from that task, so it needs no value of its own', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const project = await t.task({ title: 'Project', props: { priority: p('P2') } });
    const s2 = await t.schema();
    let id = '';
    const under = parseFilter(`open & under:id:"${project}"`, s2.filter); // as a task's pinned view filters ([VIEW-05])
    if (!under.ok) throw new Error(under.error.message);
    await inTx(
      t.ctx,
      async (tx) =>
        void (id = await createView(tx, t.ctx, s2, {
          pinned: true,
          name: 'Project by priority',
          filter: under.filter,
          group_by: { by: 'field', field: priority.key },
        })),
    );
    const { ctx } = commandContext(t, { view: await getView(t.ctx, id) });
    await registry.run('task.new', ctx, { title: 'Step', group: p('P2') });
    const step = (await liveTasks(t)).find((r) => r.title === 'Step')!.id;
    expect([await priorityOf(step), await ownPriority(step)]).toEqual([p('P2'), null]);
  });

  it('[CMD-29] ADR 212’s amendment, point 7: the value the summary line shows is the one the command writes, worked out where the row is', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const s2 = await t.schema();
    const parent = await t.task({ title: 'Parent', props: { priority: p('P2') } });
    const loose = await t.task({ title: 'Loose' });
    const shown = async (group: string | undefined, at: NewTaskAt, view: View | null = byPriority) =>
      previewNewTaskGroup(t.ctx, s2, {
        ...(await newTaskInputAt(t.ctx, s2, at, { title: '', group })),
        viewId: view?.id,
      }); // as the entry row asks; null: outside a view
    expect(await shown(p('P2'), { kind: 'below', after: loose })).toEqual({
      kind: 'property',
      key: priority.key,
      option: p('P2'),
    });
    expect(await shown(p('P2'), { kind: 'top' })).toEqual({ kind: 'property', key: priority.key, option: p('P2') });
    expect(await shown(p('P2'), { kind: 'subtask', parent })).toBeUndefined(); // it inherits P2 anyway
    expect(await shown(p('P1'), { kind: 'subtask', parent })).toEqual({
      kind: 'property',
      key: priority.key,
      option: p('P1'),
    });
    const child = await t.task({ title: 'Child', parentId: parent });
    expect(await shown(p('P2'), { kind: 'below', after: child })).toBeUndefined(); // review F2 of 4db2ef0: below a subtask, its parent's P2 passes down
    expect(await shown('', { kind: 'top' })).toBeUndefined(); // "No value"
    expect(await shown(undefined, { kind: 'top' })).toBeUndefined();
    expect(await shown(p('P2'), { kind: 'top' }, null)).toBeUndefined();
    const typed = await newTaskInputAt(
      t.ctx,
      s2,
      { kind: 'top' },
      { title: '', group: p('P2'), values: { tags: [], props: { priority: p('P1') } } },
    );
    expect(await previewNewTaskGroup(t.ctx, s2, { ...typed, viewId: byPriority.id })).toBeUndefined(); // a value typed wins
  });

  it('[CMD-29] [CMD-42] R-501, the owner 2026-11-21: the group’s option wins over the view’s add rule for that property, and the summary line says what is written', async () => {
    const s2 = await t.schema();
    await inTx(t.ctx, (tx) =>
      updateView(tx, t.ctx, s2, {
        id: byPriority.id,
        view: asChanged({ drop_rules: [{ field: 'priority', action: 'set', value: p('P2') }] }),
      }),
    );
    const ruled = await getView(t.ctx, byPriority.id);
    const x = await t.task({ title: 'X', props: { priority: p('P3') } });
    const input = await newTaskInputAt(t.ctx, s2, { kind: 'below', after: x }, { title: '', group: p('P3') });
    expect(await previewNewTaskGroup(t.ctx, s2, { ...input, viewId: ruled.id })).toEqual({
      kind: 'property',
      key: 'priority',
      option: p('P3'),
    });
    for (const id of ['task.new', 'task.newBelow'] as const) {
      const { ctx } = commandContext(t, { view: ruled, selection: [x] });
      await registry.run(id, ctx, { title: `Made by ${id}`, group: p('P3') });
      const made = (await liveTasks(t)).find((r) => r.title === `Made by ${id}`)!;
      expect(made.priority, id).toBe(p('P3'));
    }
  });

  it('[CMD-29] [CMD-20] review F1 of 157cb34: in a grouped view that can’t hold new tasks, the task sent to the Inbox takes the group’s option, as a typed value', async () => {
    const s2 = await t.schema();
    const filter = parseFilter('repeats', s2.filter); // [FILT-24]: a view no new task can match
    if (!filter.ok) throw new Error(filter.error.message);
    let id = '';
    await inTx(
      t.ctx,
      async (tx) =>
        void (id = await createView(tx, t.ctx, s2, {
          pinned: true,
          name: 'Held',
          filter: filter.filter,
          group_by: { by: 'field', field: s2.properties.find((x) => x.key === 'priority')!.key },
        })),
    );
    const held = await getView(t.ctx, id);
    const input = await newTaskInputAt(t.ctx, s2, { kind: 'top' }, { title: '', group: p('P1') });
    expect(await previewNewTaskGroup(t.ctx, s2, { ...input, viewId: held.id })).toEqual({
      kind: 'property',
      key: 'priority',
      option: p('P1'),
    });
    const { ctx } = commandContext(t, { view: held });
    await registry.run('task.new', ctx, { title: 'Sent to Inbox', group: p('P1') });
    const made = (await liveTasks(t)).find((r) => r.title === 'Sent to Inbox')!;
    expect([made.priority, made.inbox]).toEqual([p('P1'), true]);
  });

  it('[CMD-29] [TREE-08] R-501: a subtask of a task in a loop sync made inherits nothing, so it takes the group’s option as its own, as the line says', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const a = await t.task({ title: 'A', props: { priority: p('P2') } });
    const b = await t.task({ title: 'B', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // a loop the repair hasn't fixed yet
    const s2 = await t.schema();
    const input = await newTaskInputAt(t.ctx, s2, { kind: 'subtask', parent: a }, { title: '', group: p('P2') });
    expect(await previewNewTaskGroup(t.ctx, s2, { ...input, viewId: byPriority.id })).toEqual({
      kind: 'property',
      key: 'priority',
      option: p('P2'),
    });
    const sub = await make('task.newSubtask', { title: 'Sub', group: p('P2') }, [a]);
    expect([await priorityOf(sub), await ownPriority(sub)]).toEqual([p('P2'), p('P2')]);
  });

  it('[CMD-29] [VIEW-18] a new top-level task’s entry row is drawn in the group the view’s rules give it, “No value” without one', async () => {
    expect(await newTaskPlace(t.ctx, await t.schema(), byPriority)).toEqual({ parent: null, group: '' });
    const s2 = await t.schema();
    await inTx(t.ctx, (tx) =>
      updateView(tx, t.ctx, s2, {
        id: byPriority.id,
        view: asChanged({ drop_rules: [{ field: 'priority', action: 'set', value: p('P1') }] }),
      }),
    );
    expect(await newTaskPlace(t.ctx, await t.schema(), await getView(t.ctx, byPriority.id))).toEqual({
      parent: null,
      group: p('P1'),
    });
  });
});

describe('groupValueAfter: what the drag’s hint says a drop will leave (ADR 229 decision 3)', () => {
  it('[TREE-06] [PROP-17] its own value, the group’s, or what its new parent passes down when nothing can hold another', async () => {
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const s2 = await t.schema();
    const p1 = await t.task({ title: 'P1', props: { priority: p('P1') } });
    const kid = await t.task({ title: 'Kid', parentId: p1 });
    const [task, parent] = await Promise.all([getTask(t.ctx, s2, kid), getTask(t.ctx, s2, p1)]);
    const into = (value: string | null) => groupDropOf(s2, byPriority, value ?? '', TZ)!;
    expect(groupValueAfter(into(p('P2')), task!, parent!)).toBe(p('P2')); // takes the group's
    expect(groupValueAfter(into(null), task!, parent!)).toBe(p('P1')); // "No value" can't hold it under P1
    expect(groupValueAfter(into(null), task!, null)).toBeNull(); // at the top level it can
  });
});
