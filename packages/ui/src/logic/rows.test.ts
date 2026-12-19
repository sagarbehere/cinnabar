import type { OutlineItem } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import {
  buildRows,
  chipsInGroup,
  domIdOfKey,
  groupOfKey,
  headingAbove,
  inTaskList,
  shownAncestors,
  taskOfKey,
  tasksInView,
  withEntryRow,
} from './rows';
import { addDays, asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Chip } from './format';

const task = (id: string, depth: number, matched = true): OutlineItem => ({ id, depth, matched, dimmed: !matched });
const TITLES: Record<string, string> = {
  app: 'Todo app',
  spike: 'Evolu spike',
  sql: 'Raw SQL',
  home: 'Home',
  call: 'Call',
  loose: 'Loose',
};
const base = { collapsed: new Set<string>(), titleOf: (id: string) => TITLES[id] ?? id, today: FIXTURE_TODAY };
const show = (rows: ReturnType<typeof buildRows>) =>
  rows.map((r) =>
    r.kind !== 'task'
      ? `# ${r.title}`
      : `${'  '.repeat(r.depth)}${r.id}${r.hasChildren ? (r.expanded ? ' ▾' : ' ▸') : ''}`,
  );

describe('list rows', () => {
  const items: OutlineItem[] = [
    task('loose', 0),
    task('app', 0, false),
    task('spike', 1),
    task('sql', 2),
    task('home', 0, false),
    task('call', 1),
  ];

  it('[UI-43] groups by top-level task: a non-matching top-level task leads its group as a normal row, not a heading', () => {
    const rows = buildRows(items, { ...base, groupBy: { by: 'root' } });
    expect(show(rows)).toEqual(['loose', 'app ▾', '  spike ▾', '    sql', 'home ▾', '  call']);
    expect(rows.filter((r) => r.kind !== 'task')).toEqual([]);
    expect(rows.find((r) => r.kind === 'task' && r.id === 'app')).toMatchObject({
      kind: 'task',
      item: { dimmed: true },
    });
  });

  it('[VIEW-20] the “At a set time” section comes first under its heading, flat with its parent’s hint, keyed apart; the rest as before', () => {
    const timed: OutlineItem[] = [
      { ...task('call', 0), breadcrumbIds: ['home'], timed: true },
      { ...task('loose', 0), timed: true },
    ];
    const rows = buildRows(
      [...timed, task('app', 0, false), task('spike', 1), task('home', 0, false), task('call', 1)],
      { ...base, groupBy: { by: 'root' } },
    );
    expect(show(rows)).toEqual([
      '# At a set time',
      'call',
      'loose',
      '# Any time',
      'app ▾',
      '  spike',
      'home ▾',
      '  call',
    ]);
    expect(rows[1]).toMatchObject({ kind: 'task', key: '~call', parentTitle: 'Home', timed: true });
    expect(rows.filter((r) => r.kind === 'task' && r.id === 'call').map((r) => r.key)).toEqual(['~call', 'call']);
    expect(domIdOfKey('~call')).toBe('task-call-at-a-time');
    expect(buildRows([task('loose', 0)], { ...base, groupBy: { by: 'root' } }).some((r) => r.kind !== 'task')).toBe(
      false,
    ); // none at a set time: no heading
  });

  it('[VIEW-20] R-400, D117: a parent collapsed below the section doesn’t hide its subtask from the section; below, it hides as before', () => {
    const items: OutlineItem[] = [
      { ...task('call', 0), breadcrumbIds: ['home'], timed: true },
      task('home', 0, false),
      task('call', 1),
    ];
    const rows = buildRows(items, { ...base, groupBy: { by: 'root' }, collapsed: new Set(['home']) });
    expect(show(rows)).toEqual(['# At a set time', 'call', '# Any time', 'home ▸']);
  });

  it('[VIEW-20] the rest below the section has a heading of its own, “Any time”, keyed apart; none without the section or with no rest', () => {
    const timed: OutlineItem = { ...task('call', 0), timed: true };
    const rest = [task('loose', 0), task('app', 0)];
    const rows = buildRows([timed, ...rest], { ...base, groupBy: { by: 'root' } });
    expect(show(rows)).toEqual(['# At a set time', 'call', '# Any time', 'loose', 'app']);
    expect(rows[2]).toEqual({ kind: 'section', key: '~rest', title: 'Any time' }); // no group heading's `h:<value>`, no row's key
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    expect(show(buildRows([timed], { ...base, groupBy: null }))).toEqual(['# At a set time', 'call']); // nothing below: no heading for it
    expect(show(buildRows(rest, { ...base, groupBy: null }))).toEqual(['loose', 'app']); // no section: neither heading
  });

  it('[VIEW-20] grouped by a date, the rest’s heading sits above the groups’ headings, which head their rows as before', () => {
    const at = (item: OutlineItem, groupValue: string | null): OutlineItem => ({ ...item, groupValue });
    const rows = buildRows([{ ...task('call', 0), timed: true }, at(task('loose', 0), FIXTURE_TODAY)], {
      ...base,
      groupBy: { by: 'field', field: asPropKey('do_date') },
    });
    expect(rows.map((r) => `${r.kind} ${r.key}`)).toEqual([
      'section ~heading',
      'task ~call',
      'section ~rest',
      `group h:${FIXTURE_TODAY}`,
      `task loose@${FIXTURE_TODAY}`,
    ]);
    expect(headingAbove(rows, 4)?.row.group).toBe(FIXTURE_TODAY); // the group's heading is nearer than the rest's
  });

  it('hides collapsed subtrees', () => {
    expect(show(buildRows(items, { ...base, groupBy: { by: 'root' }, collapsed: new Set(['spike']) }))).toEqual([
      'loose',
      'app ▾',
      '  spike ▸',
      'home ▾',
      '  call',
    ]);
  });

  it('without grouping keeps the tree as is', () => {
    expect(show(buildRows(items, { ...base, groupBy: null }))[1]).toBe('app ▾');
  });

  it('[FILT-14] groups by a date field: each group has its own tree, and a repeated parent gets a key per group', () => {
    const at = (item: OutlineItem, groupValue: string | null): OutlineItem => ({ ...item, groupValue });
    const grouped = [
      at(task('loose', 0), null),
      at(task('app', 0, false), '2026-09-28'),
      at(task('spike', 1), '2026-09-28'),
      at(task('sql', 2), '2026-09-28'),
      at(task('app', 0, false), '2026-09-30'),
      at(task('call', 1), '2026-09-30'),
    ];
    const rows = buildRows(grouped, { ...base, groupBy: { by: 'field', field: 'do_date' } });
    expect(show(rows)).toEqual([
      '# No value',
      'loose',
      '# Mon 28 Sep · Tomorrow',
      'app ▾',
      '  spike ▾',
      '    sql',
      '# Wed 30 Sep',
      'app ▾',
      '  call',
    ]);
    const keys = rows.filter((r) => r.kind === 'task').map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => taskOfKey(k) === 'app')).toEqual(['app@2026-09-28', 'app@2026-09-30']);
    expect(domIdOfKey('app@2026-09-30')).toBe('task-app-in-2026-09-30');
    expect(domIdOfKey('app')).toBe('task-app');
  });

  it('[CMD-55] ADR 212’s amendment of 2026-11-23, decision 15: a fold is the copy’s: a parent folded in one group stays open in the other', () => {
    const at = (item: OutlineItem, groupValue: string): OutlineItem => ({ ...item, groupValue });
    const grouped = [
      at(task('app', 0, false), '2026-09-28'),
      at(task('spike', 1), '2026-09-28'),
      at(task('app', 0, false), '2026-09-30'),
      at(task('call', 1), '2026-09-30'),
    ];
    const opts = { ...base, groupBy: { by: 'field' as const, field: asPropKey('do_date') } };
    expect(show(buildRows(grouped, { ...opts, collapsed: new Set(['app@2026-09-28']) }))).toEqual([
      '# Mon 28 Sep · Tomorrow',
      'app ▸',
      '# Wed 30 Sep',
      'app ▾',
      '  call',
    ]);
    // the task's id alone (a fold kept before) folds no copy in a grouped view
    expect(show(buildRows(grouped, { ...opts, collapsed: new Set(['app']) }))).toContain('  spike');
  });

  it('[VIEW-18] a date group’s heading names yesterday, today and tomorrow after the day, as the chips do; no other day (the owner, 2026-11-14)', () => {
    const at = (id: string, groupValue: string): OutlineItem => ({ ...task(id, 0), groupValue });
    const days = [-1, 0, 1, 2].map((n) => addDays(FIXTURE_TODAY, n)); // Sat 26 to Tue 29 Sep
    const rows = buildRows(
      days.map((d, i) => at(`t${i}`, d)),
      { ...base, groupBy: { by: 'field', field: 'due_date' } },
    );
    expect(rows.filter((r) => r.kind !== 'task').map((r) => r.title)).toEqual([
      'Sat 26 Sep · Yesterday',
      'Sun 27 Sep · Today',
      'Mon 28 Sep · Tomorrow',
      'Tue 29 Sep',
    ]);
    const tomorrow = addDays(FIXTURE_TODAY, 1);
    const nextDay = buildRows([at('t', tomorrow)], {
      ...base,
      today: tomorrow,
      groupBy: { by: 'field', field: 'do_date' },
    }); // the day turned
    expect(nextDay.find((r) => r.kind !== 'task')?.title).toBe('Mon 28 Sep · Today');
  });

  it('[VIEW-18] draws the groups in the order core gives them, never re-sorting (R-60)', () => {
    const at = (item: OutlineItem, groupValue: string | null): OutlineItem => ({ ...item, groupValue });
    const rows = buildRows([at(task('call', 0), '2026-09-30'), at(task('loose', 0), null)], {
      ...base,
      groupBy: { by: 'field', field: 'do_date' },
    });
    expect(show(rows)).toEqual(['# Wed 30 Sep', 'call', '# No value', 'loose']);
  });

  it('[CMD-29] [VIEW-18] B-169: an empty group asked for is drawn as its heading alone, among the others in their order: first, between, last; one that holds tasks once', () => {
    const at = (id: string, groupValue: string | null): OutlineItem => ({ ...task(id, 0), groupValue });
    const groupOptions = [
      { id: 'o-p1', label: 'P1' },
      { id: 'o-p2', label: 'P2' },
      { id: 'o-p3', label: 'P3' },
    ];
    const rank = ['o-p1', 'o-p2', 'o-p3', '']; // core's groupOrderOf for a property: its options, then none
    const order = (a: string, b: string) => rank.indexOf(a) - rank.indexOf(b);
    const drawn = (values: string[]) =>
      show(
        buildRows([at('call', 'o-p2')], {
          ...base,
          groupBy: { by: 'field', field: asPropKey('priority') },
          groupOptions,
          emptyGroups: { values, order },
        }),
      );
    expect(drawn(['o-p1'])).toEqual(['# P1', '# P2', 'call']);
    expect(drawn(['o-p3', ''])).toEqual(['# P2', 'call', '# P3', '# No value']);
    expect(drawn(['', 'o-p1', 'o-p3'])).toEqual(['# P1', '# P2', 'call', '# P3', '# No value']); // asked in any order
    expect(drawn(['o-p2'])).toEqual(['# P2', 'call']);
    expect(drawn([])).toEqual(['# P2', 'call']);
  });

  it('[VIEW-18] ADR 212: a choice property’s groups are headed by their option’s label; no value by “No value”', () => {
    const at = (id: string, groupValue: string | null): OutlineItem => ({ ...task(id, 0), groupValue });
    const groupOptions = [
      { id: 'o-p1', label: 'P1' },
      { id: 'o-p2', label: 'P2' },
    ];
    const rows = buildRows([at('call', 'o-p1'), at('home', 'o-p2'), at('loose', null)], {
      ...base,
      groupBy: { by: 'field', field: asPropKey('priority') },
      groupOptions,
    });
    expect(show(rows)).toEqual(['# P1', 'call', '# P2', 'home', '# No value', 'loose']);
    expect(rows.flatMap((r) => (r.kind === 'group' ? [r.group] : []))).toEqual(['o-p1', 'o-p2', '']);
    expect(rows.filter((r) => r.kind === 'task').map((r) => r.key)).toEqual(['call@o-p1', 'home@o-p2', 'loose@']);
    expect(['call@o-p1', 'loose@', 'call', '~call', 'call@times'].map(groupOfKey)).toEqual([
      'o-p1',
      '',
      undefined,
      undefined,
      'times',
    ]); // the "At a set time" section is no group (review F1 of fe2f84b); R-503: an option id `times` is a group like any
    expect([domIdOfKey('~call'), domIdOfKey('call@o-p1'), domIdOfKey('call@times')]).toEqual([
      'task-call-at-a-time',
      'task-call-in-o-p1',
      'task-call-in-times',
    ]); // the section's row is its own element
  });

  it("[FILT-15] a flat row with a parent carries the parent's title for the hint", () => {
    const flat: OutlineItem[] = [
      { ...task('sql', 0), breadcrumbIds: ['app', 'spike'] },
      { ...task('loose', 0), breadcrumbIds: [] },
    ];
    const rows = buildRows(flat, { ...base, groupBy: null });
    expect(rows.map((r) => (r.kind === 'task' ? [r.id, r.parentTitle] : null))).toEqual([
      ['sql', 'Evolu spike'],
      ['loose', undefined],
    ]);
  });

  it('[UI-29] the tasks in view are every task row shown, whether its data is loaded or not (ADR 183, review F3 of 107df03)', () => {
    const rows = buildRows([task('app', 0), task('spike', 1), task('home', 0)], { ...base, groupBy: null });
    expect(tasksInView([...rows, { kind: 'entry', key: 'entry', depth: 0 }, undefined])).toEqual([
      'app',
      'spike',
      'home',
    ]); // the entry row and a row not built yet aside
  });
});

describe('withEntryRow', () => {
  const rows = buildRows([task('app', 0), task('spike', 1), task('home', 0)], { ...base, groupBy: { by: 'root' } });
  const keys = (anchorKey: string | null, phone = false) =>
    withEntryRow(rows, { anchorKey, depth: 1 }, phone).map((r) => r.key);

  it('[CMD-27] the entry row after its anchor, first with none, last when its anchor is no longer drawn', () => {
    expect(keys('spike')).toEqual(['app', 'spike', '__entry', 'home']);
    expect(keys(null)).toEqual(['__entry', 'app', 'spike', 'home']);
    expect(keys('gone')).toEqual(['app', 'spike', 'home', '__entry']);
    expect(withEntryRow(rows, null, false).map((r) => r.key)).toEqual(['app', 'spike', 'home']);
  });

  it('[UI-25] on the phone the entry is a sheet, not a row', () => {
    expect(keys('spike', true)).toEqual(['app', 'spike', 'home']);
  });

  it('[VIEW-20] after the section’s last row, the entry row is drawn under the rest’s heading, shown for it while the rest has no row', () => {
    const timed: OutlineItem = { ...task('call', 0), timed: true };
    const at = (items: OutlineItem[], anchorKey: string | null, depth = 0) =>
      withEntryRow(buildRows(items, { ...base, groupBy: null }), { anchorKey, depth }, false).map((r) => r.key);
    expect(at([timed], '~call')).toEqual(['~heading', '~call', '~rest', '__entry']); // nothing below yet
    expect(at([timed], 'gone')).toEqual(['~heading', '~call', '~rest', '__entry']); // its anchor gone: last, still in the rest
    expect(at([timed, task('loose', 0)], '~call')).toEqual(['~heading', '~call', '~rest', '__entry', 'loose']); // under the heading drawn
    expect(at([timed, { ...task('app', 0), timed: true }], '~call')).toEqual(['~heading', '~call', '__entry', '~app']); // between two section rows: as before
    expect(at([timed], '~call', 1)).toEqual(['~heading', '~call', '__entry']); // a subtask's: under its task, as before
    expect(at([timed], null)).toEqual(['__entry', '~heading', '~call']); // first: as before
  });
});

describe('inTaskList (R-256)', () => {
  it('[CMD-28] an element with TaskList’s tree around it is in it; one without, or none, isn’t', () => {
    const asked: string[] = [];
    const el = (tree: boolean) => ({
      closest: (selector: string) => (asked.push(selector), tree ? ({} as Element) : null),
    });
    expect([inTaskList(el(true)), inTaskList(el(false)), inTaskList(null)]).toEqual([true, false, false]);
    expect(asked).toEqual(['[role=tree]', '[role=tree]']); // TaskList.vue's role="tree"
  });
});

describe('shownAncestors', () => {
  const outline = [
    { id: 'a', depth: 0 },
    { id: 'b', depth: 1 },
    { id: 'c', depth: 2 },
    { id: 'd', depth: 1 },
    { id: 'e', depth: 0 },
  ];
  const of = (shown: string, ids: string) => Object.fromEntries(shownAncestors(outline, new Set(shown), [...ids]));
  it('[CMD-55] each task itself if shown, else its nearest ancestor shown, skipping earlier siblings and their subtasks; one walk for all', () => {
    expect(of('abcde', 'c')).toEqual({ c: 'c' });
    expect(of('ae', 'cde')).toEqual({ c: 'a', d: 'a', e: 'e' });
    expect(of('abe', 'd')).toEqual({ d: 'a' }); // b is d's sibling, not its parent
    expect(of('e', 'cz')).toEqual({}); // none shown above c; z not in the outline
  });
});

describe('[UI-10] the open-subtasks chip in a group (ADR 212’s amendment, point 9)', () => {
  const open: Chip = {
    kind: 'open',
    text: '7',
    tone: 'plain',
    counts: { kind: 'open', open: 7, shown: 7 },
    label: '7 open subtasks, at all levels',
  };
  const chips: Chip[] = [open, { kind: 'tag', text: '#home', tone: 'accent' }];
  it('[UI-10] keeps its number; its label adds how many this group draws below it; nothing changes outside a group', () => {
    expect(chipsInGroup(chips, 1)).toEqual([
      { ...open, label: '7 open subtasks, at all levels · 1 in this group' },
      chips[1],
    ]);
    expect(chipsInGroup(chips, undefined)).toBe(chips);
    const fewerInView: Chip[] = [{ ...open, counts: { kind: 'open', open: 12, shown: 10 } }];
    expect(chipsInGroup(fewerInView, 0)[0]?.label).toBe(
      '12 open subtasks, at all levels · 10 in this view · none in this group',
    );
  });

  it('[UI-10] [VIEW-22] a progress chip keeps its "4/9"; its label adds the open ones this group draws, in progress’s words', () => {
    const progress: Chip = {
      kind: 'progress',
      text: '4/9',
      tone: 'plain',
      counts: { kind: 'progress', open: 5, progress: { done: 4, total: 9 }, shown: 3 },
      label: '4 of 9 done, at all levels · 3 open in this view',
    };
    expect(chipsInGroup([progress], 1)).toEqual([
      { ...progress, label: '4 of 9 done, at all levels · 3 open in this view · 1 open in this group' },
    ]);
    expect(chipsInGroup([progress], 0)[0]?.label).toBe(
      '4 of 9 done, at all levels · 3 open in this view · none open in this group',
    );
  });
});
