import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { filterSummary, formatDeadline, formatDue, rowChips, formatDeletedAt, type ChipProperty } from './format';

const TODAY = '2026-09-27'; // Sunday

describe('chips', () => {
  it('[UI-11] deadlines are always absolute "Ddd D Mon", with the year when not current', () => {
    expect(formatDeadline('2026-10-03', TODAY)).toBe('Sat 3 Oct');
    expect(formatDeadline('2026-09-29', TODAY)).toBe('Tue 29 Sep');
    expect(formatDeadline('2027-01-05', TODAY)).toBe('Tue 5 Jan 2027');
  });

  it('[UI-12] due dates are relative within six days, otherwise short; overdue is red', () => {
    expect(formatDue('2026-09-27', TODAY)).toEqual({ text: 'Due Today', overdue: false });
    expect(formatDue('2026-09-28', TODAY)).toEqual({ text: 'Due Tomorrow', overdue: false });
    expect(formatDue('2026-09-30', TODAY)).toEqual({ text: 'Due Wed', overdue: false });
    expect(formatDue('2026-10-03', TODAY)).toEqual({ text: 'Due Sat', overdue: false });
    expect(formatDue('2026-10-12', TODAY)).toEqual({ text: 'Due 12 Oct', overdue: false });
    expect(formatDue('2026-09-20', TODAY)).toEqual({ text: 'Due 20 Sep', overdue: true });
    expect(formatDue('2027-03-01', TODAY)).toEqual({ text: 'Due 1 Mar 2027', overdue: false });
  });

  it('[UI-10] the chip is the number of open tasks below, at all levels, and absent when none are open', () => {
    expect(rowChips({ open_descendant_count: 19 }, { today: TODAY, chipProps: [] })).toEqual([{ kind: 'open', text: '19', tone: 'plain', label: '19 open subtasks, at all levels' }]);
    expect(rowChips({ open_descendant_count: 1 }, { today: TODAY, chipProps: [] })[0]?.label).toBe('1 open subtask, at all levels');
    expect(rowChips({ open_descendant_count: 0, child_count: 3 }, { today: TODAY, chipProps: [] })).toEqual([]); // all done: no chip
    expect(rowChips({ child_count: 0, open_child_count: 0 }, { today: TODAY, chipProps: [] })).toEqual([]);
    // The label adds how many the view shows, only when that's fewer.
    expect(rowChips({ open_descendant_count: 12 }, { today: TODAY, chipProps: [], shownBelow: 10 })[0]?.label).toBe('12 open subtasks, at all levels · 10 in this view');
    expect(rowChips({ open_descendant_count: 12 }, { today: TODAY, chipProps: [], shownBelow: 12 })[0]?.label).toBe('12 open subtasks, at all levels');
    expect(rowChips({ open_descendant_count: 12 }, { today: TODAY, chipProps: [], shownBelow: 10 })[0]?.text).toBe('12'); // the number itself never changes
  });

  it('[UI-09] tags show as #tag in the accent color', () => {
    expect(rowChips({ tags: ['sync', 'deep work'] }, { today: TODAY, chipProps: [] })).toEqual([
      { kind: 'tag', text: '#sync', tone: 'accent', tag: 'sync' },
      { kind: 'tag', text: '#deep work', tone: 'accent', tag: 'deep work' },
    ]);
  });

  it('[UI-08] chips come in order: overdue, open subtasks, tags, chip props, due, deadline', () => {
    const task = {
      status: 'open', do_date: '2026-09-24', open_descendant_count: 2, tags: ['vps'],
      priority: 'p1', estimate: 60, due_date: '2026-09-30', deadline: '2026-10-03',
    };
    const chipProps: ChipProperty[] = [
      { key: 'priority', name: 'Priority', type: 'select', options: [{ id: 'p1', label: 'P1' }] },
      { key: 'estimate', name: 'Estimate', type: 'duration' },
    ];
    expect(rowChips(task, { today: TODAY, chipProps }).map((c) => [c.kind, c.text])).toEqual([
      ['overdue', 'Overdue'], ['open', '2'], ['tag', '#vps'], ['prop', 'P1'], ['prop', '1h'], ['due', 'Due Wed'], ['deadline', 'Sat 3 Oct'],
    ]);
  });

  it('[UI-75] a yes/no chip shows the property’s name when yes, and nothing when no (ADR 071)', () => {
    const chipProps: ChipProperty[] = [{ key: 'urgent', name: 'Urgent', type: 'boolean' }];
    const props = (urgent: unknown) => rowChips({ status: 'open', urgent }, { today: TODAY, chipProps }).filter((c) => c.kind === 'prop').map((c) => c.text);
    expect(props(true)).toEqual(['Urgent']);
    expect(props(false)).toEqual([]);
  });

  it('[VIEW-10] open tasks with a do date before today are marked overdue', () => {
    const overdue = (t: Record<string, unknown>) => rowChips(t, { today: TODAY, chipProps: [] }).some((c) => c.kind === 'overdue');
    expect(overdue({ status: 'open', do_date: '2026-09-24' })).toBe(true);
    expect(overdue({ status: 'open', do_date: '2026-09-27' })).toBe(false);
    expect(overdue({ status: 'done', do_date: '2026-09-24' })).toBe(false);
  });
});

describe('filter pill', () => {
  it('[VIEW-04] [UI-45] the filter pill spells out the whole filter and grouping, "by top-level task"', () => {
    const r = parseFilter('open & do <= today', { properties: [] });
    if (!r.ok) throw new Error(r.error.message);
    expect(filterSummary(r.filter, { properties: [] }, { by: 'root' })).toBe('open · do ≤ today · by top-level task');
    expect(filterSummary({ all: [] }, { properties: [] }, null)).toBe('all tasks');
  });

  it('[VIEW-04] a date grouping reads by its label, never the column name (ADR 068)', () => {
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'do_date' })).toBe('all tasks · by do date');
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'due_date' })).toBe('all tasks · by due date');
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'deadline' })).toBe('all tasks · by deadline');
  });
});

describe('formatDeletedAt', () => {
  it('[UI-63] says when a task went to the Trash, in local time', () => {
    const at = (d: number, h: number, m: number) => new Date(2026, 8, d, h, m).toISOString();
    expect(formatDeletedAt(at(30, 14, 5), '2026-09-30')).toBe('Today 14:05');
    expect(formatDeletedAt(at(28, 9, 0), '2026-09-30')).toBe('Mon 28 Sep');
    expect(formatDeletedAt(null, '2026-09-30')).toBe('Deleted earlier');
  });
});
