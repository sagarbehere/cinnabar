import type { OutlineItem } from '@cmtodo/core';
import { describe, expect, it } from 'vitest';
import { parseDateInput } from './dates';
import { buildRows, domIdOfKey, taskOfKey } from './rows';

const task = (id: string, depth: number, matched = true): OutlineItem => ({ kind: 'task', id, depth, matched, dimmed: !matched });
const TITLES: Record<string, string> = { app: 'Todo app', spike: 'Evolu spike', sql: 'Raw SQL', home: 'Home', call: 'Call', loose: 'Loose' };
const base = { collapsed: new Set<string>(), titleOf: (id: string) => TITLES[id] ?? id, today: '2026-09-27' };
const show = (rows: ReturnType<typeof buildRows>) =>
  rows.map((r) => (r.kind === 'heading' ? `# ${r.title}` : r.kind === 'task' ? `${'  '.repeat(r.depth)}${r.id}${r.hasChildren ? (r.expanded ? ' ▾' : ' ▸') : ''}` : `${'  '.repeat(r.depth)}(${r.count} completed)`));

describe('list rows', () => {
  const items: OutlineItem[] = [
    task('loose', 0), task('app', 0, false), task('spike', 1), task('sql', 2),
    { kind: 'completed-toggle', id: 'spike', depth: 2, matched: false, dimmed: false, count: 1, expanded: false },
    task('home', 0, false), task('call', 1),
  ];

  it('[UI-43] groups by top-level task: a non-matching top-level task leads its group as a normal row, not a heading', () => {
    const rows = buildRows(items, { ...base, groupBy: { by: 'root' } });
    expect(show(rows)).toEqual(['loose', 'app ▾', '  spike ▾', '    sql', '    (1 completed)', 'home ▾', '  call']);
    expect(rows.filter((r) => r.kind === 'heading')).toEqual([]);
    expect(rows.find((r) => r.kind === 'task' && r.id === 'app')).toMatchObject({ kind: 'task', item: { dimmed: true } });
  });

  it('hides collapsed subtrees', () => {
    expect(show(buildRows(items, { ...base, groupBy: { by: 'root' }, collapsed: new Set(['spike']) }))).toEqual(['loose', 'app ▾', '  spike ▸', 'home ▾', '  call']);
  });

  it('without grouping keeps the tree as is', () => {
    expect(show(buildRows(items, { ...base, groupBy: null }))[1]).toBe('app ▾');
  });

  it('[FILT-14] groups by a date field: each group has its own tree, and a repeated parent gets a key per group', () => {
    const at = (item: OutlineItem, groupValue: string | null): OutlineItem => ({ ...item, groupValue });
    const grouped = [
      at(task('loose', 0), null),
      at(task('app', 0, false), '2026-09-28'), at(task('spike', 1), '2026-09-28'), at(task('sql', 2), '2026-09-28'),
      at(task('app', 0, false), '2026-09-30'), at(task('call', 1), '2026-09-30'),
    ];
    const rows = buildRows(grouped, { ...base, groupBy: { by: 'field', field: 'do_date' } });
    expect(show(rows)).toEqual(['# No value', 'loose', '# Mon 28 Sep', 'app ▾', '  spike ▾', '    sql', '# Wed 30 Sep', 'app ▾', '  call']);
    const keys = rows.filter((r) => r.kind === 'task').map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => taskOfKey(k) === 'app')).toEqual(['app@2026-09-28', 'app@2026-09-30']);
    expect(domIdOfKey('app@2026-09-30')).toBe('task-app-in-2026-09-30');
    expect(domIdOfKey('app')).toBe('task-app');
  });

  it('[FILT-15] a flat row with a parent carries the parent\'s title for the hint', () => {
    const flat: OutlineItem[] = [{ ...task('sql', 0), breadcrumbIds: ['app', 'spike'] }, { ...task('loose', 0), breadcrumbIds: [] }];
    const rows = buildRows(flat, { ...base, groupBy: null });
    expect(rows.map((r) => (r.kind === 'task' ? [r.id, r.parentTitle] : null))).toEqual([['sql', 'Evolu spike'], ['loose', undefined]]);
  });
});

describe('date input', () => {
  it('[CMD-14] the do-date picker understands natural language', () => {
    const today = '2026-09-27';
    expect(parseDateInput('tmrw', today)).toBe('2026-09-28');
    expect(parseDateInput('tomorrow', today)).toBe('2026-09-28');
    expect(parseDateInput('next fri', today)).toBe('2026-10-02');
    expect(parseDateInput('in 3 days', today)).toBe('2026-09-30');
    expect(parseDateInput('oct 5', today)).toBe('2026-10-05');
    expect(parseDateInput('today', today)).toBe('2026-09-27');
    expect(parseDateInput('2026-12-24', today)).toBe('2026-12-24');
    expect(parseDateInput('clear', today)).toBeNull();
    expect(parseDateInput('purple', today)).toBeUndefined();
  });

  it('[CMD-21] typed dates are all or nothing, with the past only when asked for', () => {
    const today = '2026-09-28'; // a Monday
    // Words that aren't part of the date: no match rather than a guess.
    expect(parseDateInput('first monday of nov', today)).toBeUndefined();
    expect(parseDateInput('dentist fri', today)).toBeUndefined();
    expect(parseDateInput('fri or sat', today)).toBeUndefined();
    // Allowed extras: a leading on/by/at/due, and a time (dropped).
    expect(parseDateInput('by friday', today)).toBe('2026-10-02');
    expect(parseDateInput('on oct 5', today)).toBe('2026-10-05');
    expect(parseDateInput('due tmrw', today)).toBe('2026-09-29');
    expect(parseDateInput('tomorrow 5pm', today)).toBe('2026-09-29');
    // "the" is optional.
    expect(parseDateInput('day after tomorrow', today)).toBe('2026-09-30');
    expect(parseDateInput('the day after tomorrow', today)).toBe('2026-09-30');
    expect(parseDateInput('day before yesterday', today)).toBe('2026-09-26');
    // The past only when the input points back.
    expect(parseDateInput('last fri', today)).toBe('2026-09-25');
    expect(parseDateInput('2 days ago', today)).toBe('2026-09-26');
    expect(parseDateInput('yesterday', today)).toBe('2026-09-27');
    // Otherwise the next matching date.
    expect(parseDateInput('fri', today)).toBe('2026-10-02');
    expect(parseDateInput('next fri', today)).toBe('2026-10-09');
    expect(parseDateInput('sep 1', today)).toBe('2027-09-01');
    expect(parseDateInput('in 2 weeks', today)).toBe('2026-10-12');
    expect(parseDateInput('10/5', today)).toBe('2026-10-05');
  });
});
