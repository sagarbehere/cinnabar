import type { OutlineItem } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { buildRows, domIdOfKey, followRows, taskOfKey } from './rows';

const task = (id: string, depth: number, matched = true): OutlineItem => ({ kind: 'task', id, depth, matched, dimmed: !matched });
const TITLES: Record<string, string> = { app: 'Todo app', spike: 'Evolu spike', sql: 'Raw SQL', home: 'Home', call: 'Call', loose: 'Loose' };
const base = { collapsed: new Set<string>(), titleOf: (id: string) => TITLES[id] ?? id, today: '2026-09-27' };
const show = (rows: ReturnType<typeof buildRows>) =>
  rows.map((r) => (r.kind === 'heading' ? `# ${r.title}` : `${'  '.repeat(r.depth)}${r.id}${r.hasChildren ? (r.expanded ? ' ▾' : ' ▸') : ''}`));

describe('list rows', () => {
  const items: OutlineItem[] = [
    task('loose', 0), task('app', 0, false), task('spike', 1), task('sql', 2),
    task('home', 0, false), task('call', 1),
  ];

  it('[UI-43] groups by top-level task: a non-matching top-level task leads its group as a normal row, not a heading', () => {
    const rows = buildRows(items, { ...base, groupBy: { by: 'root' } });
    expect(show(rows)).toEqual(['loose', 'app ▾', '  spike ▾', '    sql', 'home ▾', '  call']);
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

describe('[UI-48] the selection follows rows that leave the list', () => {
  const before = ['a', 'b', 'c', 'd'];

  it('[UI-48] nothing changes when no selected task and not the cursor left', () => {
    expect(followRows(before, ['a', 'b', 'd'], ['a'], 'a')).toBeNull();
  });

  it('[UI-48] a selected task that left is unselected, the pane closes, and the next row is selected', () => {
    expect(followRows(before, ['a', 'c', 'd'], ['b'], 'b')).toEqual({ selection: [], closeDetail: true, cursor: { to: 'c', select: true } });
  });

  it('[UI-48] the last row leaving selects the previous one; the whole list leaving selects nothing', () => {
    expect(followRows(before, ['a', 'b', 'c'], ['d'], 'd')).toEqual({ selection: [], closeDetail: true, cursor: { to: 'c', select: true } });
    expect(followRows(before, [], ['d'], 'd')).toEqual({ selection: [], closeDetail: true, cursor: { to: null, select: false } });
  });

  it('[UI-48] with other tasks still selected, the cursor moves but the selection stays theirs', () => {
    expect(followRows(before, ['a', 'c', 'd'], ['a', 'b'], 'b')).toEqual({ selection: ['a'], closeDetail: true, cursor: { to: 'c', select: false } });
    expect(followRows(before, ['b', 'c', 'd'], ['a', 'c'], 'c')).toEqual({ selection: ['c'], closeDetail: true, cursor: 'keep' });
  });

  it('[UI-48] [FILT-14] a task that moved to another date group keeps the cursor on its new row', () => {
    expect(followRows(['a@2026-09-28', 'b'], ['b', 'a@2026-09-30'], ['a'], 'a@2026-09-28'))
      .toEqual({ selection: ['a'], closeDetail: false, cursor: { to: 'a@2026-09-30', select: false } });
  });

  it('[UI-48] a task that wasn’t in the list (opened from the palette) is left alone', () => {
    expect(followRows(before, before, ['elsewhere'], null)).toBeNull();
  });
});
