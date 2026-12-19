import { sortingOf } from './sorting';
import { formatFilter, parseFilter, MATCH_ALL, BUILTIN_FIELDS, isChipField } from '@cinnabar/filter';
import { badgeNumber, belowChoice, countByDefault, countChoice, storedBelow, storedCount } from './view-counts';
import { beforeEach, describe, expect, it } from 'vitest';
import { displayFilter } from './display';
import { blankTaskRow, planViewRules } from './drop-rules';
import { groupingOf, listGroupingOf, type GroupBy } from './grouping';
import { loadSchema, queryTasks } from './query';
import { queryOutlineMarked } from './outline';
import { inTx } from './tx';
import { completeTaskTx } from './tasks';
import {
  addMockProperties,
  byPriorityView,
  createdInView,
  createTestCore,
  optionId,
  readTask,
  type TestCore,
  writtenElsewhere,
  runOp,
} from './testing';
import { dropRuleProblems } from './rule-check';
import { revert } from './undo-rows';
import { applyViewToTasksTx, isDropTarget, type ViewApplyResult } from './into-view';
import { newTaskPlace } from './new-task-in-view';
import {
  BUILTIN_VIEWS,
  seedNewAccount,
  getView,
  loadViews,
  listNeedsRepair,
  viewNeedsRepair,
  viewProblems,
  viewRepairPatch,
  type View,
  type ViewInput,
  type ViewPatch,
  NEW_VIEW,
  offersNewTask,
  viewInputOf,
  viewToOpen,
} from './views';
import { builtinViewId } from './ids';
import {
  createSidebarGroup,
  createView,
  deleteView,
  pinTaskAsView,
  resetView,
  restoreBuiltinViews,
  updateView,
  viewShapeProblem,
} from './operations/views';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { asChanged } from './changed';
import { createTask } from './operations/tasks';
import { changePropertyType, deleteProperty, updateProperty } from './operations/properties';
import { previewTypeChange } from './properties';
import { setInherited } from './operations/settings';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

const builtin = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));

it('[PROP-12] [VIEW-01] every built-in view’s stored settings have their form: none reads as unreadable (B-04 review F1)', async () => {
  const views = await loadViews(t.ctx);
  expect(views.filter((v) => v.is_builtin)).toHaveLength(BUILTIN_VIEWS.length);
  expect(views.filter((v) => v.unreadable).map((v) => v.name)).toEqual([]);
});
const drop = async (view: View, ids: string[]) => {
  const schema = await t.schema();
  let results: ViewApplyResult[] = [];
  const set = await inTx(t.ctx, async (tx) => {
    results = (await applyViewToTasksTx(tx, t.ctx, schema, { view, ids })) as ViewApplyResult[]; // no rule here completes
  });
  return { results, set };
};
const task = (id: string) => readTask(t, id);
const customView = (filter: string, drop_rules: View['drop_rules'] = []): View => {
  const r = parseFilter(filter, { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  return {
    ...(BUILTIN_VIEWS[0] as unknown as View),
    id: 'custom',
    name: 'Custom',
    filter: r.filter,
    drop_rules,
    chip_props: [],
    is_builtin: false,
  } as View; // a stored view always has chip_props
};
const parse = async (core: TestCore, text: string) => {
  const r = parseFilter(text, (await core.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};
/** A view of your own like the old built-in This week (ADR 031): its only rule is inferred, do → today. */
const weekView = (): View => ({ ...customView('open & do in this_week'), name: 'My week' });

describe('built-in views', () => {
  it('[VIEW-01] are ordinary view rows defined only by the filter language', async () => {
    const views = await loadViews(t.ctx);
    expect(views.map((v) => v.name)).toEqual([
      'Inbox',
      'Today',
      'Upcoming',
      'Anytime',
      'Someday',
      'Logbook',
      'All tasks',
    ]);
    const schema = await t.schema();
    for (const v of views) {
      expect(v.is_builtin).toBe(true);
      // Each filter round-trips through the text syntax: nothing is special-cased in code.
      const text = formatFilter(v.filter, schema.filter);
      const parsed = parseFilter(text, schema.filter);
      expect(parsed.ok && parsed.filter).toEqual(v.filter);
    }
  });

  it('[VIEW-01] use deterministic ids, so every device seeds the same rows', async () => {
    const other = createTestCore();
    await seedNewAccount(other.ctx);
    expect((await loadViews(other.ctx)).map((v) => v.id)).toEqual((await loadViews(t.ctx)).map((v) => v.id));
    expect(await loadViews(t.ctx)).toHaveLength(7);
  });

  it('[VIEW-08] the Logbook is seeded flat, every other built-in view as a tree (ADR 245)', async () => {
    const modes = Object.fromEntries((await loadViews(t.ctx)).map((v) => [v.name, v.hierarchy_mode]));
    expect(modes).toEqual({
      Inbox: 'context',
      Today: 'context',
      Upcoming: 'context',
      Anytime: 'context',
      Someday: 'context',
      Logbook: 'flat',
      'All tasks': 'context',
    });
  });

  it('[VIEW-08] [VIEW-20] seed filter, sort, grouping and drop rules match the spec table', async () => {
    const schema = await t.schema();
    const summary = Object.fromEntries(
      (await loadViews(t.ctx)).map((v) => [
        v.name,
        { filter: formatFilter(v.filter, schema.filter), sort: v.sort, group: v.group_by, rules: v.drop_rules },
      ]),
    );
    expect(summary).toEqual({
      Inbox: {
        filter: 'open & inbox & no do & no tags & !someday',
        sort: { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }], subtasks: false },
        group: null,
        rules: [],
      },
      Today: {
        filter: 'open & (do <= today | due <= today | deadline <= today)',
        sort: { kind: 'manual', times: 'asc' },
        group: { by: 'root' }, // [VIEW-20]
        rules: [{ field: 'do_date', action: 'set', value: { rel: 'today' } }],
      },
      Upcoming: {
        filter: 'open & do > today',
        sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] },
        group: { by: 'field', field: 'do_date' },
        rules: [{ field: 'do_date', action: 'set', value: { rel: 'tomorrow' } }],
      },
      Anytime: { filter: 'open & no do & !someday', sort: { kind: 'manual' }, group: { by: 'root' }, rules: [] },
      Someday: {
        filter: 'open & someday',
        sort: { kind: 'manual' },
        group: { by: 'root' },
        rules: [{ field: 'do_date', action: 'clear' }],
      },
      Logbook: {
        filter: 'done',
        sort: { kind: 'fields', fields: [{ field: 'completed_at', dir: 'desc' }] },
        group: null,
        rules: [{ field: 'status', action: 'set', value: 'done' }],
      },
      'All tasks': {
        filter: '',
        sort: { kind: 'manual' },
        group: { by: 'root' },
        rules: [{ field: 'inbox', action: 'set', value: true }],
      },
    });
  });

  it('[VIEW-02] "Restore built-in views" also adds a built-in this account never had (a later version’s, ADR 083)', async () => {
    const bare = createTestCore(); // an account whose built-ins were never written here
    let restored = 0;
    await inTx(bare.ctx, async (tx) => void (restored = await restoreBuiltinViews(tx, bare.ctx)));
    expect(restored).toBe(7);
    expect((await loadViews(bare.ctx)).filter((v) => v.is_builtin).map((v) => v.name)).toEqual(
      BUILTIN_VIEWS.map((s) => s.name),
    );
  });

  it('[VIEW-02] can be edited and deleted like any view', async () => {
    const today = await builtin('today');
    await writtenElsewhere(t, 'view', today.id, { name: 'My day' });
    expect((await getView(t.ctx, today.id)).name).toBe('My day');
    await inTx(t.ctx, (tx) => deleteView(tx, t.ctx, { id: today.id }));
    expect((await loadViews(t.ctx)).map((v) => v.id)).not.toContain(today.id);
  });

  it('[VIEW-03] reset restores the seed filter, display settings and drop rules', async () => {
    const upcoming = await builtin('upcoming');
    await writtenElsewhere(t, 'view', upcoming.id, {
      filter: JSON.stringify({ all: [] }),
      hierarchy_mode: 'flat',
      drop_rules: '[]',
      sort: JSON.stringify({ kind: 'manual' }),
    });
    await inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: upcoming.id }));
    const after = await getView(t.ctx, upcoming.id);
    expect(after).toMatchObject({
      filter: upcoming.filter,
      hierarchy_mode: 'context',
      drop_rules: upcoming.drop_rules,
      sort: upcoming.sort,
    });
    await expect(inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: 'not-builtin' }))).rejects.toThrow(
      /Only built-in views/,
    );
  });

  it('[VIEW-06] [VIEW-07] a list needs no layout options; another layout is refused, whatever its options', () => {
    expect(viewShapeProblem({ name: 'A' })).toBeNull();
    expect(viewShapeProblem({ name: 'A', layout: 'list' })).toBeNull();
    for (const layout of ['board', 'calendar', 'gantt'])
      expect(viewShapeProblem({ name: 'A', layout })).toBe('A view is shown as a list; this one names another layout.');
  });
});

describe('drop and add rules', () => {
  it('[DROP-01] drop, add-while-open and Move to… use the same rules', async () => {
    const thisWeek = weekView();
    // Drop / Move to…: applyViewToTasksTx; add: newTaskChanges (`createdInView`). Both plan through planViewRules.
    const dropped = await t.task({ title: 'dropped', inbox: false }); // out of the Inbox, as a new task here: a drop would take it out ([DROP-05])
    const { results } = await drop(thisWeek, [dropped]);
    const added = await createdInView(t, thisWeek, { title: 'added' });
    expect(results[0]!.changes).toEqual([{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }]);
    expect(added.changes).toEqual(results[0]!.changes);
    expect((await task(dropped)).do_date).toBe(FIXTURE_TODAY);
    expect((await task(added.id)).do_date).toBe(FIXTURE_TODAY);
  });

  it('[DROP-02] relative rule values resolve at the moment of the drop', async () => {
    const upcoming = await builtin('upcoming');
    const id = await t.task({ title: 'x' });
    await drop(upcoming, [id]);
    expect((await task(id)).do_date).toBe('2026-09-28'); // tomorrow, relative to the clock's today
  });

  it('[DROP-03] effective rules are the inverter’s output extended by explicit rules', async () => {
    const view = customView('open & #work', [{ field: 'deadline', action: 'set', value: { rel: 'end_of_week' } }]);
    const schema = await t.schema();
    const done = { ...blankTaskRow(t.ctx), status: 'done' as const };
    const plan = planViewRules(schema, view, done, false);
    expect(plan).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [
        { field: 'status', action: 'set', value: 'open' },
        { field: 'tags', action: 'add', value: 'work' },
        { field: 'deadline', action: 'set', value: FIXTURE_TODAY },
      ],
    });
  });

  it('[DROP-04] explicit rules override inferred rules on the same field', async () => {
    const view = customView('open & do in this_week', [
      { field: 'do_date', action: 'set', value: { rel: 'end_of_week' } },
    ]);
    const plan = planViewRules(await t.schema(), view, blankTaskRow(t.ctx), false);
    expect(plan.ok && plan.changes).toEqual([{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }]);
    const upcoming = planViewRules(
      await t.schema(),
      await builtin('upcoming'),
      { ...blankTaskRow(t.ctx), status: 'done' },
      false,
    );
    expect(upcoming.ok && upcoming.changes).toEqual([
      { field: 'status', action: 'set', value: 'open' },
      { field: 'do_date', action: 'set', value: '2026-09-28' },
    ]);
  });

  it('[DROP-05] a task that already matches is left alone: "Already in <View>"', async () => {
    const today = await builtin('today');
    const id = await t.task({ title: 'x', do_date: FIXTURE_TODAY, tags: ['keep'] });
    const { results, set } = await drop(weekView(), [id]);
    expect(results).toEqual([{ taskId: id, outcome: 'already', changes: [], message: 'Already in My week' }]);
    expect(set.forward).toEqual([]);
    const other = await drop(today, [id]);
    expect(other.results[0]!.message).toBe('Already in Today');
  });

  it('[DROP-06] set, set_if_empty, add, remove and clear', async () => {
    const schema = await t.schema();
    const row = { ...blankTaskRow(t.ctx), deadline: '2026-10-10', tags: ['old', 'keep'] };
    const view = customView('open', [
      { field: 'do_date', action: 'set', value: '2026-10-01' },
      { field: 'deadline', action: 'set_if_empty', value: '2026-10-05' },
      { field: 'due_date', action: 'set_if_empty', value: '2026-10-06' },
      { field: 'tags', action: 'add', value: 'new' },
      { field: 'tags', action: 'remove', value: 'old' },
      { field: 'do_time', action: 'clear' },
    ]);
    const plan = planViewRules(schema, view, { ...row, status: 'done' }, false);
    expect(plan.ok && plan.changes).toEqual([
      { field: 'status', action: 'set', value: 'open' },
      { field: 'do_date', action: 'set', value: '2026-10-01' },
      { field: 'due_date', action: 'set', value: '2026-10-06' }, // deadline was not empty, so it's kept
      { field: 'tags', action: 'add', value: 'new' },
      { field: 'tags', action: 'remove', value: 'old' },
      { field: 'do_time', action: 'clear' },
    ]);
  });

  it('[DROP-07] uninvertible views without explicit rules are not drop targets', async () => {
    const schema = await t.schema();
    const targets = Object.fromEntries((await loadViews(t.ctx)).map((v) => [v.name, isDropTarget(t.ctx, schema, v)]));
    expect(targets).toEqual({
      Inbox: true,
      Today: true,
      Upcoming: true,
      Anytime: true,
      Someday: true,
      Logbook: true,
      'All tasks': true,
    });
    expect(isDropTarget(t.ctx, schema, customView('deadline within next 7d'))).toBe(false);
    expect(isDropTarget(t.ctx, schema, customView('created_by = hermes'))).toBe(false);
    expect(isDropTarget(t.ctx, schema, customView('#work | #vps'))).toBe(false);
    expect(
      isDropTarget(t.ctx, schema, customView('#work | #vps', [{ field: 'tags', action: 'add', value: 'work' }])),
    ).toBe(true);
  });

  it('[DROP-07] the word "sql" in a filter is not raw SQL: such a view is a drop target and infers its rules (R-05)', async () => {
    const schema = await t.schema();
    expect(isDropTarget(t.ctx, schema, customView('#sql'))).toBe(true);
    expect(isDropTarget(t.ctx, schema, customView('sql:"1"'))).toBe(false);
    const id = await t.task({ title: 'x' });
    const { results } = await drop(customView('#sql'), [id]);
    expect(results[0]).toMatchObject({ outcome: 'changed' });
    expect((await task(id)).tags).toEqual(['sql']);
    const added = await createdInView(t, customView('#sql'), { title: 'new' });
    expect((await task(added.id)).tags).toEqual(['sql']);
    // A title rule can't be inferred, so explicit rules are checked against it, not skipped as raw SQL.
    const titled = customView('title contains "sql"', [{ field: 'tags', action: 'add', value: 'x' }]);
    expect(planViewRules(schema, titled, blankTaskRow(t.ctx), false)).toMatchObject({ ok: false });
    expect(dropRuleProblems(t.ctx, schema, titled, [])).not.toEqual([]);
  });

  it('[DROP-10] undoing a drop reverts all its changes in one transaction', async () => {
    await addMockProperties(t);
    const id = await t.task({ title: 'x', someday: true, status: 'done', do_date: '2026-10-01' });
    const before = await task(id);
    const { set } = await drop(await builtin('anytime'), [id]);
    expect(await task(id)).toMatchObject({ status: 'open', someday: false, do_date: null });
    await revert(t.ctx, set);
    const after = await task(id);
    expect(after).toMatchObject({ status: before.status, tags: before.tags, completed_at: before.completed_at });
  });

  it('[DROP-11] a multi-select drop applies the rules per task, undone in one step', async () => {
    const a = await t.task({ title: 'a', do_date: '2026-10-20' });
    const b = await t.task({ title: 'b', status: 'done' });
    const c = await t.task({ title: 'c', do_date: '2026-09-25' }); // already in Today
    const { results, set } = await drop(await builtin('today'), [a, b, c]);
    expect(results.map((r) => [r.outcome, r.changes])).toEqual([
      ['changed', [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }]],
      [
        'changed',
        [
          { field: 'status', action: 'set', value: 'open' },
          { field: 'do_date', action: 'set', value: FIXTURE_TODAY },
          { field: 'inbox', action: 'set', value: false },
        ],
      ], // [DATA-63] made in the Inbox
      ['already', []],
    ]);
    await revert(t.ctx, set);
    expect((await task(a)).do_date).toBe('2026-10-20');
    expect(await task(b)).toMatchObject({ status: 'done', do_date: null });
  });

  it('reparents through an under filter and appends the task last', async () => {
    const project = await t.task({ title: 'Todo app' });
    await t.task({ title: 'existing', parentId: project });
    const loose = await t.task({ title: 'loose' });
    const schema = await loadSchema(t.ctx);
    const view = {
      ...customView('open'),
      filter: { all: [{ under: project }, { not: { field: 'status', op: 'eq' as const, value: 'done' } }] },
    };
    await inTx(t.ctx, async (tx) => void (await applyViewToTasksTx(tx, t.ctx, schema, { view, ids: [loose] })));
    expect((await task(loose)).parent_id).toBe(project);
    await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, loose));
  });
});

describe('views', () => {
  it('[VIEW-05] "Pin as view" makes an open-only view of the branch, named after the task, in the chosen group', async () => {
    const t = createTestCore();
    const project = await t.task({ title: 'Todo app' });
    await t.task({ title: 'Evolu spike', parentId: project });
    await t.task({ title: 'Pick a name', parentId: project, status: 'done' });
    let groupId = '';
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      groupId = await createSidebarGroup(tx, t.ctx, { name: 'Projects' });
    });
    const s = await t.schema();
    await inTx(t.ctx, async (tx) => {
      viewId = await pinTaskAsView(tx, t.ctx, s, { taskId: project, groupId: groupId });
    });
    const v = await getView(t.ctx, viewId);
    expect(v).toMatchObject({
      name: 'Todo app',
      filter: { all: [await parse(t, 'open'), { under: project }] },
      sidebar_group_id: groupId,
      is_builtin: false,
      pinned: true,
    });
    expect((await queryTasks(t.ctx, s, { filter: v.filter })).map((r) => r.title)).toEqual(['Evolu spike']);
    // An ordinary filter: without `open`, the done task shows too.
    expect((await queryTasks(t.ctx, s, { filter: { under: project } })).map((r) => r.title).sort()).toEqual([
      'Evolu spike',
      'Pick a name',
    ]);
  });

  it('[CMD-29] [INV-11] [VIEW-05] [VIEW-18] where a new top-level task lands in a view: the parent and the date group its rules give, as creating it there gives them', async () => {
    const project = await t.task({ title: 'Todo app' });
    const s = await t.schema();
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      viewId = await pinTaskAsView(tx, t.ctx, s, { taskId: project, groupId: null });
    });
    const views = await loadViews(t.ctx);
    const made = async (view: View) => {
      let id = '';
      await inTx(t.ctx, async (tx) => {
        id = (await createTask(tx, t.ctx, s, { title: 'Write tests', viewId: view.id })).id; // as ⌘N's Enter makes it
      });
      return readTask(t, id);
    };
    const pinned = await getView(t.ctx, viewId);
    expect(await newTaskPlace(t.ctx, s, pinned)).toEqual({ parent: project });
    expect((await made(pinned)).parent_id).toBe(project);
    const upcoming = views.find((v) => v.name === 'Upcoming')!; // grouped by the do date; its rule: tomorrow
    expect(await newTaskPlace(t.ctx, s, upcoming)).toEqual({ parent: null, group: (await made(upcoming)).do_date });
    expect(
      await newTaskPlace(
        t.ctx,
        s,
        views.find((v) => v.name === 'Inbox')!,
      ),
    ).toEqual({ parent: null }); // no parent rule, not grouped
    expect(await newTaskPlace(t.ctx, s, customView('created_by = hermes'))).toEqual({ parent: null }); // takes no tasks
  });

  it('[CMD-29] [DATA-31] R-485: a rule clearing a date the parent gives: the new task’s group is the parent’s day, as tasks_v reads the task Enter makes', async () => {
    const project = await t.task({ title: 'Todo app', do_date: '2026-10-05' });
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'do_date', inherited: true })); // the do date passed down
    const s = await t.schema();
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      viewId = await pinTaskAsView(tx, t.ctx, s, { taskId: project, groupId: null });
    });
    await inTx(t.ctx, async (tx) =>
      updateView(tx, t.ctx, s, {
        id: viewId,
        view: asChanged({
          group_by: { by: 'field', field: 'do_date' },
          drop_rules: [{ field: 'do_date', action: 'clear' }],
        }),
      }),
    );
    const view = await getView(t.ctx, viewId);
    let made = '';
    await inTx(t.ctx, async (tx) => {
      made = (await createTask(tx, t.ctx, s, { title: 'Write tests', viewId })).id;
    });
    const rows = await queryOutlineMarked(t.ctx, s, view.filter, { grouping: { date: 'do_date' } });
    const shown = rows.find((r) => r.id === made)?.group_value; // the group the list draws it in (tasks_v: its own, else its parent's)
    expect(shown).toBe('2026-10-05');
    expect(await newTaskPlace(t.ctx, s, view)).toEqual({ parent: project, group: shown });
  });

  it('[VIEW-07] only the list layout can be chosen in v1', async () => {
    const t = createTestCore();
    const s = await t.schema();
    await expect(
      inTx(
        t.ctx,
        async (tx) =>
          void (await createView(tx, t.ctx, s, {
            pinned: true,
            name: 'Board',
            filter: { all: [] },
            layout: 'board',
            layout_opts: { column_prop: 'status' },
          })),
      ),
    ).rejects.toThrow(/A view is shown as a list/);
    await seedNewAccount(t.ctx);
    const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
    await expect(
      inTx(t.ctx, (tx) =>
        updateView(tx, t.ctx, s, {
          id: today.id,
          view: asChanged({
            ...viewInputOf(today, s.filter),
            layout: 'calendar' as const,
            layout_opts: { date_field: 'do_date' },
          }),
        }),
      ),
    ).rejects.toThrow(/A view is shown as a list/);
  });

  it('[VIEW-11] a view’s sort orders siblings (context) or all matches (flat); empty values last', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (l: string) => optionId(s, 'priority', l);
    const parent = await t.task({ title: 'Parent' });
    await t.task({ title: 'b-P3', parentId: parent, props: { priority: p('P3') } });
    await t.task({ title: 'a-none', parentId: parent });
    await t.task({ title: 'c-P1', parentId: parent, props: { priority: p('P1') } });
    await t.task({ title: 'loose-P2', props: { priority: p('P2') } });
    const byPriority = { kind: 'fields' as const, fields: [{ field: 'priority', dir: 'asc' as const }] };
    const schema = await t.schema();
    const titles = (d: Awaited<ReturnType<typeof displayFilter>>) => d.items.map((i) => i.task.title);
    const context = await displayFilter(t.ctx, schema, { all: [] }, 'context', { sort: byPriority });
    // Roots: loose-P2 (P2) before Parent (no priority); Parent's children: P1, P3, then none.
    expect(titles(context)).toEqual(['loose-P2', 'Parent', 'c-P1', 'b-P3', 'a-none']);
    const flat = await displayFilter(t.ctx, schema, { all: [] }, 'flat', { sort: byPriority });
    expect(titles(flat)).toEqual(['c-P1', 'loose-P2', 'b-P3', 'Parent', 'a-none']);
    const manual = await displayFilter(t.ctx, schema, { all: [] }, 'context');
    expect(titles(manual)).toEqual(['Parent', 'b-P3', 'a-none', 'c-P1', 'loose-P2']);
    const desc = await displayFilter(t.ctx, schema, { all: [] }, 'flat', {
      sort: { kind: 'fields', fields: [{ field: 'priority', dir: 'desc' }] },
    });
    expect(titles(desc).slice(0, 3)).toEqual(['b-P3', 'loose-P2', 'c-P1']);
  });

  it('[VIEW-18] [FILT-14] ADR 212: grouped by a choice property, the groups come in option order, no value last; the sort orders each group; a task’s group is its value as it inherits it', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (l: string) => optionId(s, 'priority', l);
    const priority = s.properties.find((x) => x.key === 'priority')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: priority.id, edit: { inherited: true } }));
    const parent = await t.task({ title: 'Parent', props: { priority: p('P2') } });
    await t.task({ title: 'b-inherits', parentId: parent }); // P2, from its parent
    await t.task({ title: 'a-own-P1', parentId: parent, props: { priority: p('P1') } });
    await t.task({ title: 'z-P1', props: { priority: p('P1') } });
    await t.task({ title: 'none' });
    const schema = await t.schema();
    const grouping = listGroupingOf({ group_by: { by: 'field', field: 'priority' } }, schema.filter);
    if (!grouping) throw new Error('priority groups');
    const line = (i: { groupValue?: string | null; depth: number; task: { title: string }; dimmed: boolean }) =>
      `${i.groupValue === null ? '—' : schema.properties.find((x) => x.key === 'priority')!.options.find((o) => o.id === i.groupValue)?.label} ${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`;
    const byTitle = { kind: 'fields' as const, fields: [{ field: 'title', dir: 'asc' as const }] };
    const flat = await displayFilter(t.ctx, schema, { all: [] }, 'flat', { grouping, sort: byTitle });
    expect(flat.items.map(line)).toEqual(['P1 a-own-P1', 'P1 z-P1', 'P2 Parent', 'P2 b-inherits', '— none']); // by title: code point order (`ordinal`)
    const context = await displayFilter(t.ctx, schema, { all: [] }, 'context', { grouping });
    // each group laid out on its own: Parent shown, dimmed, over its P1 subtask, and itself in P2 with the one inheriting
    expect(context.items.map(line)).toEqual([
      'P1 Parent (dimmed)',
      'P1   a-own-P1',
      'P1 z-P1',
      'P2 Parent',
      'P2   b-inherits',
      '— none',
    ]);
  });
});

describe('[VIEW-18] what a view may be grouped by', () => {
  const NOT_ALLOWED = 'Views can be grouped by top-level task, do date, due date, deadline or a choice property.';
  // What an agent's tool or an import could pass: the type allows only the dates and a property's key.
  const grouped = (field: string) => ({ by: 'field', field }) as unknown as GroupBy;
  beforeEach(() => addMockProperties(t)); // `context` (multi-choice) and `urgent` (yes/no) exist, so only the grouping is wrong

  it('[VIEW-18] creating or updating a view grouped by anything else fails', async () => {
    const s = await t.schema();
    for (const field of ['context', 'urgent', 'title']) {
      // a key no property has is an unknown field first (`grouping.test.ts` reads it too)
      const input: ViewInput = { name: 'Odd', filter: { all: [] }, group_by: grouped(field) };
      await expect(
        inTx(t.ctx, async (tx) => void (await createView(tx, t.ctx, s, { ...input, pinned: true }))),
      ).rejects.toThrow(NOT_ALLOWED);
      const today = await builtin('today');
      await expect(
        inTx(t.ctx, (tx) =>
          updateView(tx, t.ctx, s, { id: today.id, view: asChanged({ ...input, name: today.name }) }),
        ),
      ).rejects.toThrow(NOT_ALLOWED);
    }
  });

  it('[PROP-14] R-361: a chosen chip naming a built-in field that can’t be a chip is a problem, said as setBuiltinChip refuses it; one that can be, none', async () => {
    const upcoming = await builtin('upcoming');
    const s = await t.schema();
    for (const f of BUILTIN_FIELDS) {
      const problems = viewProblems(s, { ...upcoming, chips: 'chosen', chip_props: [f.name] });
      expect(problems, f.name).toEqual(isChipField(f.name) ? [] : [`${f.name} can’t be a chip.`]);
    }
    expect(viewProblems(s, { ...upcoming, chips: 'default', chip_props: ['status'] })).toEqual([]); // the kept list refers to nothing
  });

  it('[VIEW-18] a stored view grouped by anything else needs repair and reads as ungrouped', async () => {
    const upcoming = await builtin('upcoming');
    await writtenElsewhere(t, 'view', upcoming.id, { group_by: JSON.stringify(grouped('context')) });
    const stored = await builtin('upcoming');
    const s = await t.schema();
    expect(viewProblems(s, stored)).toEqual([NOT_ALLOWED]);
    expect(viewNeedsRepair(s, stored)).toBe(true);
    expect(groupingOf(stored, s.filter)).toBeNull();
    expect(listGroupingOf(stored, s.filter)).toBeUndefined();
  });

  it('[VIEW-18] [PROP-18] ADR 212 decision 17: a grouping gone alone leaves the list readable; one in no form read, or beside another problem, doesn’t', async () => {
    const upcoming = await builtin('upcoming');
    const s = await t.schema();
    const as = (group_by: unknown, more: Partial<View> = {}): View => ({ ...upcoming, group_by, ...more }) as View;
    for (const field of ['gone', 'context', 'tags']) {
      const v = as(grouped(field)); // a property deleted, one no longer a choice, a built-in field no view groups by
      expect([viewNeedsRepair(s, v), listNeedsRepair(s, v)], field).toEqual([true, false]);
    }
    for (const junk of [{ by: 'x' }, 7]) expect(listNeedsRepair(s, as(junk)), JSON.stringify(junk)).toBe(true);
    const both = as(grouped('gone'), { filter: { field: 'gone', op: 'eq', value: 'high' } });
    expect(listNeedsRepair(s, both)).toBe(true); // the filter names it too
    expect(listNeedsRepair(s, upcoming)).toBe(false);
  });

  it('[VIEW-18] ADR 212: a view grouped by a choice property is made and saved; with the property deleted it needs repair, and a save writes it ungrouped', async () => {
    const s = await t.schema();
    const made = await byPriorityView(t, s);
    const { id } = made;
    expect([groupingOf(made, s.filter), viewProblems(s, made)]).toEqual([{ by: 'field', field: 'priority' }, []]);
    const priority = s.properties.find((p) => p.key === 'priority')!;
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: priority.id }));
    const after = await t.schema();
    const orphan = await getView(t.ctx, id);
    expect(viewProblems(after, orphan)).toContain(NOT_ALLOWED);
    expect(groupingOf(orphan, after.filter)).toBeNull();
    expect(viewRepairPatch(orphan, after.filter)).toEqual({ group_by: null });
  });

  it('[VIEW-18] [PROP-08] ADR 212: the property made multi-choice, the view grouped by it needs repair; the type change says so first', async () => {
    const s = await t.schema();
    await byPriorityView(t, s);
    const priority = s.properties.find((p) => p.key === 'priority')!;
    expect((await previewTypeChange(t.ctx, s, priority.id, 'multi_select'))?.grouped).toEqual({
      before: 'This view is grouped by ',
      code: 'priority',
      after: ' and will need repair: By priority.',
    });
    expect(
      (await previewTypeChange(t.ctx, s, s.properties.find((p) => p.key === 'energy')!.id, 'multi_select'))?.grouped,
    ).toBeNull(); // nothing grouped by it
    await inTx(
      t.ctx,
      async (tx) => void (await changePropertyType(tx, t.ctx, s, { id: priority.id, type: 'multi_select' })),
    );
    const after = await t.schema();
    const view = (await loadViews(t.ctx)).find((v) => v.name === 'By priority')!;
    expect(viewProblems(after, view)).toContain(NOT_ALLOWED);
    expect(groupingOf(view, after.filter)).toBeNull();
  });

  it('[VIEW-11] [PROP-12] a stored sort this version can’t read needs repair with its reason, and reads as manual; fields that aren’t a list don’t stop the check', async () => {
    const upcoming = await builtin('upcoming');
    for (const sort of [{ kind: 'smart' }, { kind: 'fields', fields: 'do_date' }]) {
      await writtenElsewhere(t, 'view', upcoming.id, { sort: JSON.stringify(sort) });
      const stored = await builtin('upcoming');
      expect(viewProblems(await t.schema(), stored)).toEqual(['Views are sorted by hand or by fields.']);
      expect(sortingOf(stored)).toEqual({ kind: 'manual' });
    }
  });

  it('[PROP-12] a view whose stored JSON doesn’t parse still loads: each such column reads as its default, is named, and saving writes it as read (ADR 124 decision 6)', async () => {
    const upcoming = await builtin('upcoming');
    await writtenElsewhere(t, 'view', upcoming.id, { filter: '{', sort: 'by hand', chip_props: '[', drop_rules: '?' });
    const stored = await builtin('upcoming'); // loadViews reads it, where it used to throw
    expect(viewProblems(await t.schema(), stored)).toEqual([
      'Its filter isn’t readable.',
      'Its sort isn’t readable.',
      'Its chips isn’t readable.',
      'Its drop rules isn’t readable.',
    ]);
    expect(viewRepairPatch(stored, { properties: [] })).toEqual({
      filter: MATCH_ALL,
      sort: { kind: 'manual' },
      chip_props: [],
      drop_rules: [],
    });
    expect(viewRepairPatch(await builtin('today'), { properties: [] })).toEqual({}); // a sound view: nothing to repair
    const anytime = await builtin('anytime');
    await writtenElsewhere(t, 'view', anytime.id, { group_by: '{by', layout_opts: 'x' });
    const other = await builtin('anytime');
    expect(viewProblems(await t.schema(), other)).toEqual([
      'Its layout options isn’t readable.',
      'Its grouping isn’t readable.',
    ]);
    expect(viewRepairPatch(other, { properties: [] })).toEqual({ layout_opts: NEW_VIEW.layout_opts, group_by: null });
  });

  it('[VIEW-18] top-level task and the built-in dates are allowed', async () => {
    const s = await t.schema();
    expect(groupingOf(await builtin('today'), s.filter)).toEqual({ by: 'root' });
    expect(listGroupingOf(await builtin('upcoming'), s.filter)).toMatchObject({ date: 'do_date' });
    for (const field of ['do_date', 'due_date', 'deadline'] as const) {
      let id = '';
      await inTx(
        t.ctx,
        async (tx) =>
          void (id = await createView(tx, t.ctx, s, {
            pinned: true,
            name: field,
            filter: { all: [] },
            group_by: { by: 'field', field },
          })),
      );
      expect(listGroupingOf(await getView(t.ctx, id), s.filter)).toMatchObject({ date: field });
    }
  });
});

describe('a new view’s settings (R-68)', () => {
  it('[VIEW-05] [PROP-14] a view made with only a name, a filter and its pinning stores NEW_VIEW’s settings, read back as they were', async () => {
    const t = createTestCore();
    const id = await runOp(t, createView, { name: 'Plain', filter: { all: [] }, pinned: NEW_VIEW.pinned }); // [VIEW-16] a caller always says whether it is pinned
    const v = await getView(t.ctx, id);
    const { filter: _f, ...settings } = NEW_VIEW;
    expect(v).toMatchObject({ ...settings, name: 'Plain' });
  });
});

describe('an edit of a view writes what it names (ADR 126)', () => {
  it('[DATA-09] [UI-21] a patch of the filter leaves a name another device changed', async () => {
    const t = createTestCore();
    const id = await runOp(t, createView, { name: 'Plain', filter: { all: [] }, pinned: true });
    await writtenElsewhere(t, 'view', id, { name: 'Renamed elsewhere' });
    await runOp(t, updateView, {
      id,
      view: asChanged<ViewPatch>({ filter: { field: 'title', op: 'contains', value: 'x' } }),
    });
    expect(await getView(t.ctx, id)).toMatchObject({
      name: 'Renamed elsewhere',
      filter: { field: 'title', op: 'contains', value: 'x' },
    });
  });
  it('[DATA-09] a patch is checked as the view will be stored', async () => {
    const t = createTestCore();
    const id = await runOp(t, createView, { name: 'Plain', filter: { all: [] }, pinned: true });
    await expect(runOp(t, updateView, { id, view: asChanged({ name: ' ' }) })).rejects.toThrow(/needs a name/);
  });
});

describe('[UI-96] where New task is offered', () => {
  it('[UI-96] every view but the Logbook offers it, a saved view too', async () => {
    const t = createTestCore();
    const offered = BUILTIN_VIEWS.map((v) => [v.key, offersNewTask(t.ctx, builtinViewId(t.ctx, v.key))]);
    expect(offered.filter(([, o]) => !o)).toEqual([['logbook', false]]);
    expect(offersNewTask(t.ctx, 'a-saved-view-id')).toBe(true);
  });
});

describe('[VIEW-22] what a parent’s chip shows in a view (ADR 262)', () => {
  it('[VIEW-22] the open count in every view that chose nothing; a choice saved with the view’s other display choices; Reset clears it', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    expect((await loadViews(t.ctx)).map((v) => belowChoice(v.layout_opts))).toEqual(BUILTIN_VIEWS.map(() => 'open'));
    const anytime = builtinViewId(t.ctx, 'anytime');
    const layout_opts = { count: storedCount('excluding'), below: storedBelow('progress') };
    await runOp(t, updateView, { id: anytime, view: asChanged({ layout_opts }) });
    const saved = (await getView(t.ctx, anytime))!.layout_opts;
    expect([belowChoice(saved), countChoice(saved, 'off')]).toEqual(['progress', 'excluding']);
    await inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: anytime }));
    expect(belowChoice((await getView(t.ctx, anytime))!.layout_opts)).toBe('open');
  });
});

describe('[VIEW-21] what the sidebar counts for a view (ADR 248)', () => {
  it("[VIEW-21] with no choice: Inbox and Today without Someday, the other built-ins none, a person's view without Someday; a later version's built-in none; Reset clears a choice", async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const byKey = Object.fromEntries(
      await Promise.all(
        BUILTIN_VIEWS.map(
          async (b) => [b.key, countByDefault(t.ctx, (await getView(t.ctx, builtinViewId(t.ctx, b.key)))!)] as const,
        ),
      ),
    );
    expect(byKey).toEqual({
      inbox: 'excluding',
      today: 'excluding',
      upcoming: 'off',
      anytime: 'off',
      someday: 'off',
      logbook: 'off',
      all: 'off',
    });
    expect([countByDefault(t.ctx, { id: 'v1', is_builtin: false }), countByDefault(t.ctx, undefined)]).toEqual([
      'excluding',
      'excluding',
    ]); // a person's view, and one not made yet
    expect(countByDefault(t.ctx, { id: 'a-later-version-s', is_builtin: true })).toBe('off');
    const someday = builtinViewId(t.ctx, 'someday');
    await runOp(t, updateView, { id: someday, view: asChanged({ layout_opts: { count: storedCount('including') } }) });
    expect(countChoice((await getView(t.ctx, someday))!.layout_opts, 'off')).toBe('including');
    await inTx(t.ctx, (tx) => resetView(tx, t.ctx, { id: someday }));
    expect((await getView(t.ctx, someday))!.layout_opts).toEqual({});
  });

  it('[VIEW-21] ADR 248 decision 8: false is none, true all it matches (what "on" counted before, in any view, a copy too), \'excluding\' without Someday; anything else no choice', () => {
    expect([
      countChoice({ count: false }, 'excluding'),
      countChoice({ count: true }, 'excluding'),
      countChoice({ count: true }, 'off'),
      countChoice({ count: 'excluding' }, 'off'),
      countChoice({}, 'excluding'),
      countChoice({ count: 'including' }, 'off'), // never written: no choice
      countChoice({ count: 'yes' }, 'excluding'),
      countChoice({ count: 1 }, 'off'),
      countChoice({ count: null }, 'excluding'),
    ]).toEqual(['off', 'including', 'including', 'excluding', 'excluding', 'off', 'excluding', 'off', 'excluding']);
    const choices = ['off', 'excluding', 'including'] as const;
    expect(choices.map(storedCount)).toEqual([false, 'excluding', true]);
    expect(choices.map((c) => countChoice({ count: storedCount(c) }, 'off'))).toEqual(choices); // each reads back
  });

  it('[VIEW-21] ADR 248 decision 6: the badge shows one number: none when off or uncounted, the rest, or all', () => {
    const count = { rest: 1, someday: 8 };
    expect([
      badgeNumber('off', count),
      badgeNumber('excluding', count),
      badgeNumber('including', count),
      badgeNumber('excluding', undefined),
    ]).toEqual([undefined, 1, 9, undefined]);
  });
});

describe('the view to open when the open one is gone', () => {
  it('[VIEW-02] the last one opened, else Today, else the first left, else none', () => {
    const ctx = createTestCore().ctx;
    const today = builtinViewId(ctx, 'today');
    const views = [{ id: 'a' }, { id: today }, { id: 'b' }];
    expect(viewToOpen(views, 'b', ctx)).toBe('b');
    expect(viewToOpen(views, 'gone', ctx)).toBe(today);
    expect(viewToOpen(views, null, ctx)).toBe(today);
    expect(viewToOpen([{ id: 'a' }, { id: 'b' }], 'gone', ctx)).toBe('a'); // Today deleted
    expect(viewToOpen([], 'gone', ctx)).toBe('');
  });
});
