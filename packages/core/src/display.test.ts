import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import {
  displayFilter,
  displayOutline,
  drawnBranches,
  keptPlaces,
  withHeld,
  type LayoutOptions,
  type OutlineItem,
} from './display';
import { queryOutlineMarked } from './outline';
import { queryTasks } from './query';
import { inTx } from './tx';
import { completeTaskTx } from './tasks';
import { addMockProperties, childTitles, createTestCore, fixedClock, optionId, writtenElsewhere } from './testing';
import { listGroupingOf } from './grouping';
import type { ViewSort } from './sorting';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

async function setup() {
  const t = createTestCore();
  const app = await t.task({ title: 'Todo app' });
  const spike = await t.task({ title: 'Evolu spike', parentId: app });
  await t.task({ title: 'Raw SQL WHERE', parentId: spike, do_date: FIXTURE_TODAY });
  await t.task({ title: 'Vue wrapper', parentId: spike, status: 'done', do_date: FIXTURE_TODAY });
  await t.task({ title: 'Relay', parentId: app, do_date: FIXTURE_TODAY });
  await t.task({ title: 'Later', parentId: app, do_date: '2026-10-10' });
  await t.task({ title: 'Call electrician', do_date: '2026-09-26' });
  const schema = await t.schema();
  const r = parseFilter('open & do <= today', schema.filter);
  if (!r.ok) throw new Error(r.error.message);
  return { t, schema, filter: r.filter };
}

describe('hierarchy display', () => {
  it('[CMD-29] a task drawn as context (the entry row’s parent): dimmed under its ancestors though nothing below it matches, not counted; not in a flat list', async () => {
    const { t, schema } = await setup();
    const ids = new Map((await queryTasks(t.ctx, schema, {})).map((r) => [r.title, r.id]));
    const spike = ids.get('Evolu spike')!;
    const r = parseFilter(`open & under:"Evolu spike" & do > today`, schema.filter); // nothing under it matches
    if (!r.ok) throw new Error(r.error.message);
    const o = await displayOutline(t.ctx, schema, r.filter, 'context', { context: new Set([spike]) });
    expect(o.items.map((i) => [i.id, i.depth, i.dimmed])).toEqual([
      [ids.get('Todo app'), 0, true],
      [spike, 1, true],
    ]);
    expect(o.count).toBe(0);
    expect((await displayOutline(t.ctx, schema, r.filter, 'flat', { context: new Set([spike]) })).items).toEqual([]);
  });

  it('[TREE-08] B-51: a matching task in a parent loop (no ancestors) is still laid out, and nothing it points at is pulled in', async () => {
    const t = createTestCore();
    const at = (n: string) => t.storage.idFromString(`display ${n}`);
    await writtenElsewhere(t, [
      {
        table: 'task',
        id: at('x'),
        values: { title: 'x', status: 'open', order_key: 'a0', parent_id: at('y'), do_date: FIXTURE_TODAY },
      },
      { table: 'task', id: at('y'), values: { title: 'y', status: 'open', order_key: 'a1', parent_id: at('x') } },
    ]);
    const schema = await t.schema();
    const r = parseFilter('do <= today', schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    const rows = await queryOutlineMarked(t.ctx, schema, r.filter);
    expect(rows.map((x) => [x.id, x.matched, x.ancestor_ids])).toEqual([[at('x'), true, undefined]]);
    expect((await displayOutline(t.ctx, schema, r.filter, 'context')).items.map((i) => i.id)).toEqual([at('x')]);
  });

  it('[UI-17] [CMD-33] a task’s kept place is read from its own row: its group, its time, its sort’s values; a dimmed copy elsewhere adds nothing', () => {
    const items: OutlineItem[] = [
      { id: 'parent', depth: 0, matched: true, dimmed: false, groupValue: 'mon', sortValues: ['2026-09-28'] },
      { id: 'timed', depth: 0, matched: true, dimmed: false, timed: true, time: '09:30', breadcrumbIds: [] },
      { id: 'parent', depth: 0, matched: false, dimmed: true, groupValue: 'wed' }, // drawn for a subtask in a later group
      { id: 'child', depth: 1, matched: true, dimmed: false, groupValue: 'wed' },
    ];
    expect(Object.fromEntries(keptPlaces(items))).toEqual({
      parent: { group: 'mon', sort: ['2026-09-28'] },
      timed: { time: '09:30' },
      child: { group: 'wed' },
    });
  });

  it('[CMD-33] [UI-17] a task reopened in a view sorted by completion stays where it was drawn, by the values it was drawn with, flat and as a tree', async () => {
    const t = createTestCore();
    const ids: string[] = [];
    for (const [title, at] of [
      ['Oldest', '2026-09-25T09:00:00.000Z'],
      ['Middle', '2026-09-26T09:00:00.000Z'],
      ['Newest', '2026-09-27T09:00:00.000Z'],
    ] as const) {
      const id = await t.task({ title });
      await writtenElsewhere(t, 'task', id, { status: 'done', completed_at: at });
      ids.push(id);
    }
    const [oldest, middle, newest] = ids as [string, string, string];
    const schema = await t.schema();
    const r = parseFilter('done', schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    const sort: ViewSort = { kind: 'fields', fields: [{ field: 'completed_at', dir: 'desc' }] };
    for (const mode of ['flat', 'context'] as const) {
      const drawn = await displayOutline(t.ctx, schema, r.filter, mode, { sort });
      expect(drawn.items.map((i) => i.id)).toEqual([newest, middle, oldest]);
      const kept = keptPlaces(drawn.items).get(newest)!; // its place as drawn, read as the app reads it when the task starts to leave
      await writtenElsewhere(t, 'task', newest, { status: 'open', completed_at: null }); // reopened: no completion time now
      const leaving = { sort, lingering: new Map([[newest, {}]]) };
      // Without its values it would sort last (empty values last), out of sight in a long Logbook
      expect((await displayOutline(t.ctx, schema, r.filter, mode, leaving)).items.map((i) => i.id)).toEqual([
        middle,
        oldest,
        newest,
      ]);
      const stays = await displayOutline(t.ctx, schema, r.filter, mode, {
        ...leaving,
        lingering: new Map([[newest, kept]]),
      });
      expect(stays.items.map((i) => i.id)).toEqual([newest, middle, oldest]);
      expect(stays.count).toBe(2); // the leaving task isn't counted
      await writtenElsewhere(t, 'task', newest, { status: 'done', completed_at: '2026-09-27T09:00:00.000Z' });
    }
  });

  it('[UI-17] [CMD-33] [VIEW-18] [VIEW-20] a task changed while it leaves is laid out again where it was drawn, by its kept group and its kept time', async () => {
    const t = createTestCore();
    const later = '2026-10-10';
    const grouped = await t.task({ title: 'Grouped', do_date: FIXTURE_TODAY });
    await t.task({ title: 'Beside it', do_date: FIXTURE_TODAY });
    await t.task({ title: 'Later on', do_date: later });
    const timed = await t.task({ title: 'At nine', do_date: FIXTURE_TODAY, do_time: '09:00' });
    await t.task({ title: 'At ten', do_date: FIXTURE_TODAY, do_time: '10:00' });
    const schema = await t.schema();
    const r = parseFilter('open & do >= 2026-09-01', schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    const cases = [
      {
        id: grouped,
        options: {
          grouping: listGroupingOf({ group_by: { by: 'field', field: 'do_date' } }, schema.filter)!,
        } as LayoutOptions,
        change: { do_date: later }, // now in another day's group
      },
      { id: timed, options: { sort: { kind: 'manual', times: 'asc' } } as LayoutOptions, change: { do_time: '11:00' } }, // now after ten
    ];
    for (const { id, options, change } of cases) {
      const drawn = await displayOutline(t.ctx, schema, r.filter, 'context', options);
      const at = drawn.items.findIndex((i) => i.id === id && i.matched);
      const kept = keptPlaces(drawn.items).get(id)!;
      await writtenElsewhere(t, 'task', id, change);
      const again = await displayOutline(t.ctx, schema, r.filter, 'context', {
        ...options,
        lingering: new Map([[id, kept]]),
      });
      expect(
        again.items.findIndex((i) => i.id === id && i.matched),
        JSON.stringify(change),
      ).toBe(at);
      const { groupValue, time } = again.items[at]!;
      expect({ groupValue, time }).toEqual({ groupValue: drawn.items[at]!.groupValue, time: drawn.items[at]!.time });
    }
  });

  it('[UI-17] [VIEW-18] B-51: a lingering task that no longer matches keeps its place in a view grouped by date and sorted by a field', async () => {
    const { t, schema } = await setup();
    const tasks = await queryTasks(t.ctx, schema);
    const id = (title: string) => tasks.find((r) => r.title === title)!.id;
    const r = parseFilter('open & do >= 2026-09-01', schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    const later = id('Later');
    const o = await displayOutline(t.ctx, schema, r.filter, 'context', {
      grouping: { date: 'do_date' },
      sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
      lingering: new Map([[id('Vue wrapper'), { group: FIXTURE_TODAY }]]),
    });
    const vue = o.items.find((i) => i.id === id('Vue wrapper'));
    expect(vue).toMatchObject({ groupValue: FIXTURE_TODAY });
    expect(o.items.some((i) => i.id === later)).toBe(true);
    expect(o.count).toBe(4); // Raw SQL WHERE, Relay, Later, Call electrician; not the lingering one
  });

  it('[UI-17] [FILT-14] B-51: the outline query returns the matches, the kept (lingering) tasks and their ancestors, and nothing else', async () => {
    const { t, schema, filter } = await setup();
    const tasks = await queryTasks(t.ctx, schema);
    const id = (title: string) => tasks.find((r) => r.title === title)!.id;
    const rows = await queryOutlineMarked(t.ctx, schema, filter, { kept: [id('Vue wrapper')] });
    const shown = rows.map((r) => [tasks.find((x) => x.id === r.id)!.title, r.matched]);
    // Matches: Raw SQL WHERE, Relay, Call electrician; kept: Vue wrapper; their ancestors: Evolu spike, Todo app. Not Later.
    expect(new Map(shown as [string, boolean][])).toEqual(
      new Map([
        ['Todo app', false],
        ['Evolu spike', false],
        ['Raw SQL WHERE', true],
        ['Vue wrapper', false],
        ['Relay', true],
        ['Call electrician', true],
      ]),
    );
  });

  it('[UI-10] the outline says how many open tasks below each task the view matches', async () => {
    const { t, schema, filter } = await setup();
    const o = await displayOutline(t.ctx, schema, filter, 'context');
    const id = async (title: string) => (await queryTasks(t.ctx, schema)).find((r) => r.title === title)!.id;
    // Todo app has 4 open tasks below it (Evolu spike, Raw SQL, Relay, Later); Today-ish shows 2 (Raw SQL, Relay).
    expect(o.shownBelow?.[await id('Todo app')]).toBe(2);
    expect(o.shownBelow?.[await id('Evolu spike')]).toBe(1); // Raw SQL; the done Vue wrapper isn't counted
    expect(o.shownBelow?.[await id('Relay')]).toBeUndefined();
  });

  it('[FILT-14] context mode shows matches under their ancestors; non-matching ancestors are dimmed and not counted', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'context');
    expect(d.items.map((i) => `${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`)).toEqual([
      'Todo app (dimmed)',
      '  Evolu spike (dimmed)',
      '    Raw SQL WHERE',
      '  Relay',
      'Call electrician',
    ]);
    expect(d.count).toBe(3);
  });

  it('[FILT-14] grouped by a date, context applies within each group: a parent repeats in every group with its subtasks', async () => {
    const { t, schema } = await setup();
    const dated = parseFilter('open & do >= 2026-09-01', schema.filter);
    if (!dated.ok) throw new Error(dated.error.message);
    const d = await displayFilter(t.ctx, schema, dated.filter, 'context', { grouping: { date: 'do_date' } });
    expect(
      d.items.map((i) => `${i.groupValue} ${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`),
    ).toEqual([
      '2026-09-26 Call electrician',
      `${FIXTURE_TODAY} Todo app (dimmed)`,
      `${FIXTURE_TODAY}   Evolu spike (dimmed)`,
      `${FIXTURE_TODAY}     Raw SQL WHERE`,
      `${FIXTURE_TODAY}   Relay`,
      '2026-10-10 Todo app (dimmed)',
      '2026-10-10   Later',
    ]); // and no "Show N completed" rows in date groups
    expect(d.count).toBe(4);
    // A parent that matches in its own group is a normal row there, and dimmed elsewhere.
    const trip = await t.task({ title: 'Plan trip', do_date: '2026-10-10' });
    await t.task({ title: 'Book flights', parentId: trip, do_date: FIXTURE_TODAY });
    const again = await displayFilter(t.ctx, schema, dated.filter, 'context', { grouping: { date: 'do_date' } });
    expect(again.items.filter((i) => i.task.title === 'Plan trip').map((i) => [i.groupValue, i.dimmed])).toEqual([
      [FIXTURE_TODAY, true],
      ['2026-10-10', false],
    ]);
  });

  it('[UI-10] ADR 212’s amendment, point 9: a parent drawn in a group counts the open tasks below it there when fewer than the view draws', async () => {
    const { t, schema } = await setup();
    const dated = parseFilter('open & do >= 2026-09-01', schema.filter);
    if (!dated.ok) throw new Error(dated.error.message);
    const d = await displayFilter(t.ctx, schema, dated.filter, 'context', { grouping: { date: 'do_date' } });
    // Todo app draws 3 open matches below it in the view: 2 today (Evolu spike's Raw SQL WHERE counts at both levels), 1 later
    expect(d.items.map((i) => `${i.groupValue} ${i.task.title} ${i.shownInGroup ?? '-'}`)).toEqual([
      '2026-09-26 Call electrician -',
      `${FIXTURE_TODAY} Todo app 2`,
      `${FIXTURE_TODAY} Evolu spike -`, // all of its one, in this group
      `${FIXTURE_TODAY} Raw SQL WHERE -`,
      `${FIXTURE_TODAY} Relay -`,
      '2026-10-10 Todo app 1',
      '2026-10-10 Later -',
    ]);
    const ungrouped = await displayFilter(t.ctx, schema, dated.filter, 'context');
    expect(ungrouped.items.some((i) => i.shownInGroup !== undefined)).toBe(false);
  });

  it('[UI-10] point 9 grouped by a choice property, with the "At a set time" section first: P1 and P2 count apart, a matching parent with none in its group says 0 (review F2 of 68f696f)', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (label: string) => optionId(s, 'priority', label);
    const project = await t.task({ title: 'Project', props: { priority: p('P3') } });
    await t.task({ title: 'Urgent bit', parentId: project, props: { priority: p('P1') } });
    await t.task({ title: 'Soon bit', parentId: project, props: { priority: p('P2') } });
    await t.task({ title: 'Other soon bit', parentId: project, props: { priority: p('P2') } });
    await t.task({ title: 'Call at ten', do_date: FIXTURE_TODAY, do_time: '10:00' }); // the "At a set time" section
    const grouping = listGroupingOf({ group_by: { by: 'field', field: 'priority' } }, s.filter)!;
    const open = parseFilter('open', s.filter);
    if (!open.ok) throw new Error(open.error.message);
    const d = await displayFilter(t.ctx, s, open.filter, 'context', {
      grouping,
      sort: { kind: 'manual', times: 'asc' },
    });
    const label = (id: string) =>
      s.properties.find((x) => x.key === 'priority')!.options!.find((o) => o.id === id)?.label ?? 'none';
    expect(
      d.items
        .filter((i) => i.task.title === 'Project')
        .map((i) => `${label(i.groupValue ?? '')} ${i.dimmed ? 'dimmed' : 'match'} ${i.shownInGroup ?? '-'}`),
    ).toEqual(['P1 dimmed 1', 'P2 dimmed 2', 'P3 match 0']);
    expect(d.items.filter((i) => i.timed).map((i) => [i.task.title, i.shownInGroup])).toEqual([
      ['Call at ten', undefined],
    ]); // the section's path counted the rest
  });

  it('[UI-43] [UI-10] [UI-17] R-504: a task leaving counts in no group, nor in a parent’s “in this group”, as the view’s count leaves it out', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (label: string) => optionId(s, 'priority', label);
    const project = await t.task({ title: 'Project', props: { priority: p('P3') } });
    await t.task({ title: 'Urgent bit', parentId: project, props: { priority: p('P1') } });
    const leaving = await t.task({
      title: 'Done just now',
      parentId: project,
      status: 'done',
      props: { priority: p('P1') },
    });
    await t.task({ title: 'Loose P1', props: { priority: p('P1') } });
    const grouping = listGroupingOf({ group_by: { by: 'field', field: 'priority' } }, s.filter)!;
    const open = parseFilter('open', s.filter);
    if (!open.ok) throw new Error(open.error.message);
    for (const mode of ['context', 'flat'] as const) {
      const d = await displayOutline(t.ctx, s, open.filter, mode, { grouping, lingering: new Map([[leaving, {}]]) });
      expect(
        d.items.some((i) => i.id === leaving),
        mode,
      ).toBe(true); // still drawn while it leaves
      expect([d.count, d.groupCounts], mode).toEqual([3, { [p('P1')]: 2, [p('P3')]: 1 }]);
    }
    await t.task({ title: 'Call at ten', do_date: FIXTURE_TODAY, do_time: '10:00', props: { priority: p('P1') } }); // drawn in the "At a set time" section, which counts in no group
    const d = await displayOutline(t.ctx, s, open.filter, 'context', {
      grouping,
      lingering: new Map([[leaving, {}]]),
      sort: { kind: 'manual', times: 'asc' },
    }); // with the section's path
    expect(d.groupCounts).toEqual({ [p('P1')]: 2, [p('P3')]: 1 });
    expect(d.items.filter((i) => i.id === project).map((i) => i.shownInGroup)).toEqual([undefined, 0]); // P1: 1 below, as the view; P3: none there
  });

  it('[UI-10] [UI-17] R-504 (review F1 of 39b30c5): an open task leaving its group isn’t counted in a parent’s “in this group”', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (label: string) => optionId(s, 'priority', label);
    const project = await t.task({ title: 'Project', props: { priority: p('P3') } });
    await t.task({ title: 'Urgent bit', parentId: project, props: { priority: p('P1') } });
    await t.task({ title: 'Soon bit', parentId: project, props: { priority: p('P2') } });
    const leaving = await t.task({ title: 'Put off', parentId: project, someday: true, props: { priority: p('P1') } }); // open, no longer matching
    const grouping = listGroupingOf({ group_by: { by: 'field', field: 'priority' } }, s.filter)!;
    const shown = parseFilter('open & !someday', s.filter);
    if (!shown.ok) throw new Error(shown.error.message);
    const d = await displayOutline(t.ctx, s, shown.filter, 'context', {
      grouping,
      lingering: new Map([[leaving, {}]]),
    });
    // the view draws 2 below Project; P1 draws 1 of them (the leaving one not counted), P2 1, P3 none
    expect(d.items.filter((i) => i.id === project).map((i) => i.shownInGroup)).toEqual([1, 1, 0]);
    expect(d.groupCounts).toEqual({ [p('P1')]: 1, [p('P2')]: 1, [p('P3')]: 1 });
  });

  it('[VIEW-18] [FILT-15] a flat view grouped by a date comes in group order, no value first, tree order within a group (R-60)', async () => {
    const { t, schema } = await setup();
    const open = parseFilter('open', schema.filter);
    if (!open.ok) throw new Error(open.error.message);
    const d = await displayFilter(t.ctx, schema, open.filter, 'flat', { grouping: { date: 'do_date' } });
    expect(d.items.map((i) => `${i.groupValue} ${i.task.title}`)).toEqual([
      'null Todo app',
      'null Evolu spike',
      '2026-09-26 Call electrician',
      `${FIXTURE_TODAY} Raw SQL WHERE`,
      `${FIXTURE_TODAY} Relay`,
      '2026-10-10 Later',
    ]);
  });

  it('[FILT-15] flat mode shows only matches; each knows its ancestors (for the parent hint)', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'flat');
    expect(d.items.map((i) => [i.task.title, i.breadcrumb, i.depth, i.dimmed])).toEqual([
      ['Raw SQL WHERE', ['Todo app', 'Evolu spike'], 0, false],
      ['Relay', ['Todo app'], 0, false],
      ['Call electrician', [], 0, false],
    ]);
    expect(d.count).toBe(3);
  });

  const lines = (d: Awaited<ReturnType<typeof displayFilter>>) =>
    d.items.map((i) => `${'  '.repeat(i.depth)}${i.task.title}`);

  it('[UI-10] a view shows only its matches (no completed subtasks); each row knows how many tasks below it are open', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'context');
    expect(lines(d)).toEqual(['Todo app', '  Evolu spike', '    Raw SQL WHERE', '  Relay', 'Call electrician']); // "Vue wrapper" is done
    // Open tasks below, at every level (parents in between count): Todo app has Evolu spike, Raw SQL, Relay, Later.
    expect(d.items.map((i) => [i.task.title, i.task.open_descendant_count])).toEqual([
      ['Todo app', 4],
      ['Evolu spike', 1],
      ['Raw SQL WHERE', 0],
      ['Relay', 0],
      ['Call electrician', 0],
    ]);
    // A view whose filter matches completed tasks (the Logbook) shows them like any match.
    const logbook = parseFilter('done', schema.filter);
    if (!logbook.ok) throw new Error();
    const lb = await displayFilter(t.ctx, schema, logbook.filter, 'context');
    expect(lines(lb)).toEqual(['Todo app', '  Evolu spike', '    Vue wrapper']);
  });

  it('[UI-10] counting open subtasks stops even if synced data briefly has a parent cycle', async () => {
    const { t, schema, filter } = await setup();
    const [app, spike] = (await displayFilter(t.ctx, schema, filter, 'context')).items.map((i) => i.id);
    await writtenElsewhere(t, 'task', app!, { parent_id: spike! }); // app ⇄ spike
    const rows = await queryTasks(t.ctx, schema, { ids: [app!, spike!] });
    expect(rows.map((r) => typeof r.open_descendant_count)).toEqual(['number', 'number']);
  });

  it('[VIEW-11] with "Sort subtasks too" off, the fields sort only the top level; subtasks keep their order', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'Older capture' });
    await t.task({ title: 'first step', parentId: a });
    await t.task({ title: 'second step', parentId: a });
    await t.task({ title: 'Newer capture' });
    const schema = await t.schema();
    const all = parseFilter('open', schema.filter);
    if (!all.ok) throw new Error();
    const byCreated = { kind: 'fields' as const, fields: [{ field: 'created_at', dir: 'desc' as const }] };
    const show = async (sort: typeof byCreated & { subtasks?: boolean }) =>
      lines(await displayFilter(t.ctx, schema, all.filter, 'context', { sort }));
    expect(await show(byCreated)).toEqual(['Newer capture', 'Older capture', '  second step', '  first step']);
    expect(await show({ ...byCreated, subtasks: false })).toEqual([
      'Newer capture',
      'Older capture',
      '  first step',
      '  second step',
    ]);
  });

  it('[VIEW-11] tasks with the same time sort by position then id, the same on every device, never by creation (ADR 093)', async () => {
    const t = createTestCore({ clock: fixedClock() }); // one clock reading for every task: equal created_at
    const titles = ['One', 'Two', 'Three', 'Four', 'Five'];
    for (const title of titles) await t.task({ title });
    await t.task({ title: 'Zero', position: 'first' }); // created last, placed first
    // Six tasks: random ids match the position order by chance once in 720, so an id-only tie-break fails.
    const schema = await t.schema();
    const open = parseFilter('open', schema.filter);
    if (!open.ok) throw new Error();
    const newestFirst = { kind: 'fields' as const, fields: [{ field: 'created_at', dir: 'desc' as const }] };
    expect(lines(await displayFilter(t.ctx, schema, open.filter, 'context', { sort: newestFirst }))).toEqual([
      'Zero',
      ...titles,
    ]);
    expect(lines(await displayFilter(t.ctx, schema, open.filter, 'flat', { sort: newestFirst }))).toEqual([
      'Zero',
      ...titles,
    ]);
  });

  it('[CMD-19] [VIEW-11] siblings are drawn in order-key order, as stored: a task inserted first comes first', async () => {
    const t = createTestCore();
    const parent = await t.task({ title: 'Buy printer paper' });
    await t.task({ title: 'One', parentId: parent });
    await t.task({ title: 'Two', parentId: parent });
    await t.task({ title: 'Zero', parentId: parent, position: 'first' }); // key "Zz…", before "a0"
    const schema = await t.schema();
    const open = parseFilter('open', schema.filter);
    if (!open.ok) throw new Error();
    const drawn = lines(await displayFilter(t.ctx, schema, open.filter, 'context'));
    const stored = await childTitles(t, parent);
    expect(drawn).toEqual(['Buy printer paper', '  Zero', '  One', '  Two']);
    expect(stored.map((title) => `  ${title}`)).toEqual(drawn.slice(1)); // the same order SQLite gives
  });

  it('[UI-17] a lingering task is laid out the same whether it is done or open: present, not counted, nothing extra', async () => {
    const { t, schema, filter } = await setup();
    const relay = (await displayFilter(t.ctx, schema, filter, 'context')).items.find(
      (i) => i.task.title === 'Relay',
    )!.id;
    await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, relay));
    const gone = await displayFilter(t.ctx, schema, filter, 'context');
    expect(gone.items.map((i) => i.task.title)).not.toContain('Relay');
    const stays = await displayFilter(t.ctx, schema, filter, 'context', { lingering: new Map([[relay, {}]]) });
    const item = stays.items.find((i) => i.id === relay);
    expect(item && { matched: item.matched, dimmed: item.dimmed, depth: item.depth }).toEqual({
      matched: true,
      dimmed: false,
      depth: 1,
    }); // drawn as a match, not counted
    expect(Object.keys(item ?? {}).sort()).toEqual(
      Object.keys(stays.items.find((i) => i.task.title === 'Raw SQL WHERE') ?? {}).sort(),
    );
    expect(stays.count).toBe(2);
  });
});

describe('[CMD-61] held rows', () => {
  const item = (id: string, depth = 0, matched = true): OutlineItem => ({ id, depth, matched, dimmed: !matched });
  const ids = (items: readonly OutlineItem[]) => items.map((i) => `${i.id}${i.depth ? `:${i.depth}` : ''}`);

  it('[CMD-61] a held task is drawn where it was, with the rows below it as drawn, and its live rows, moved on, are left out', () => {
    const drawn = [item('a'), item('water'), item('pot', 1), item('b'), item('c')];
    const held = drawnBranches(drawn, new Set(['water']), new Set()).get('water');
    expect(held && { index: held.index, items: ids(held.items) }).toEqual({ index: 1, items: ['water', 'pot:1'] });
    // after the step "water" moved forward and sorts last, its subtask with it; held, both are drawn where they were
    const live = [item('a'), item('b'), item('c'), item('water'), item('pot', 1)];
    expect(ids(withHeld(live, held ? [held] : []))).toEqual(['a', 'water', 'pot:1', 'b', 'c']);
  });

  it('[CMD-61] several held in one step each land where they were; one that ends first moves none of the others', () => {
    const drawn = [item('a'), item('b'), item('c'), item('d'), item('e')];
    const branches = drawnBranches(drawn, new Set(['b', 'd']), new Set());
    const [b, d] = [branches.get('b'), branches.get('d')];
    expect([b?.index, d?.index]).toEqual([1, 2]); // the live rows before each: a; a and c
    const live = [item('a'), item('c'), item('e')]; // both left the view
    expect(ids(withHeld(live, [d!, b!]))).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids(withHeld(live, [d!]))).toEqual(['a', 'c', 'd', 'e']); // b's hold ended: d stays after c
  });

  it('[CMD-61] its index counts the live rows only: a row held already, and a task drawn inside another held one, aren’t counted or taken twice', () => {
    const drawn = [item('a'), item('old'), item('s'), item('t', 1), item('c')];
    const branches = drawnBranches(drawn, new Set(['s', 't', 'c']), new Set(['old']));
    expect([...branches].map(([id, h]) => [id, h.index, ids(h.items)])).toEqual([
      ['s', 1, ['s', 't:1']],
      ['c', 1, ['c']],
    ]);
    expect(drawnBranches([item('p', 0, false), item('s', 1)], new Set(['p']), new Set()).size).toBe(0); // only where it matches
  });

  it('[CMD-61] an index past the end, the rows around it having left meanwhile, draws it last; none held leaves the outline as it is', () => {
    expect(ids(withHeld([item('a')], [{ index: 5, items: [item('b')] }]))).toEqual(['a', 'b']);
    expect(ids(withHeld([item('a'), item('b')], []))).toEqual(['a', 'b']);
  });
});
