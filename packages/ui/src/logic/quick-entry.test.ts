import { parseQuickEntry, type PropertyDef } from '@cinnabar/core';
import { addDays, startOfNextWeek } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { formatDayDate } from './format';
import { completionAt, mergedValues, ownTints, supersedes } from './quick-entry';

const prop = (key: string, name: string, type: PropertyDef['type'], options: string[] = [], order = key): PropertyDef => ({
  id: `p-${key}`, key, name, type, options: options.map((label) => ({ id: `o-${key}-${label}`, label })),
  default_value: null, show_as_chip: false, inherited: false, order_key: order,
});
const properties = [
  prop('priority', 'Priority', 'select', ['P1', 'P2'], 'a'),
  prop('estimate', 'Estimate', 'duration', [], 'b'),
  prop('context', 'Context', 'multi_select', ['Laptop', 'Phone'], 'c'),
  prop('urgent', 'Urgent', 'boolean', [], 'd'),
];
const today = '2026-09-30'; // a Wednesday

describe('the row editor’s tints', () => {
  const task = {
    tags: ['calls', 'home'], do_date: '2026-10-02', do_date__own: '2026-10-02', due_date: '2026-10-05', due_date__own: null, deadline__own: '2026-10-06',
    someday: true, someday__own: true, inbox: true, inbox__own: true,
    priority: 'o-priority-P1', priority__own: 'o-priority-P1', estimate: 60, estimate__own: null, context__own: ['o-context-Laptop'], urgent__own: false,
  };

  it('[UI-70] the task’s own fields in order, as quick entry writes them; not Inbox, not inherited values', () => {
    expect(ownTints(task, properties, today).map((t) => t.label)).toEqual(
      ['#calls', '#home', 'Fri 2 Oct', 'deadline Tue 6 Oct', 'someday', 'priority P1', 'context Laptop', 'urgent no'],
    );
  });

  it('[CMD-44] a typed value replaces its field; tags and multi-select options add up', () => {
    const tints = ownTints(task, properties, today);
    const typed = { tags: ['work'], do_date: '2026-10-01', props: { context: ['o-context-Phone'] } };
    expect(tints.filter((t) => supersedes(typed, t)).map((t) => t.label)).toEqual(['Fri 2 Oct']);
    expect(mergedValues(tints, typed)).toEqual({
      tags: ['calls', 'home', 'work'], do_date: '2026-10-01', deadline: '2026-10-06', someday: true,
      props: { priority: 'o-priority-P1', context: ['o-context-Laptop', 'o-context-Phone'], urgent: false },
    });
  });
});

describe('completion', () => {
  it('[CMD-43] after a date field: Today, Tomorrow, the next five days, Next week, narrowed by what’s typed', () => {
    const at = (text: string) => completionAt(text, text.length, properties, [], { today, weekStart: 1 })?.items.map((i) => `${i.label}|${i.hint}|${i.insert}`);
    expect(at('Plan /Do date ')).toEqual([
      'Today|Wed 30 Sep|today ', 'Tomorrow|Thu 1 Oct|tomorrow ', 'Fri|Fri 2 Oct|fri ', 'Sat|Sat 3 Oct|sat ', 'Sun|Sun 4 Oct|sun ',
      'Mon|Mon 5 Oct|mon ', 'Tue|Tue 6 Oct|tue ', 'Next week|Mon 5 Oct|next week ',
    ]);
    expect(at('Plan /due t')).toEqual(['Today|Wed 30 Sep|today ', 'Tomorrow|Thu 1 Oct|tomorrow ', 'Sat|Sat 3 Oct|sat ', 'Tue|Tue 6 Oct|tue ', 'Next week|Mon 5 Oct|next week ']);
    expect(at('Plan /due 12 dec')).toBeUndefined(); // any other date is just typed
  });

  it('[CMD-43] Next week is the first day of next week by the week start, and its words read back to it (ADR 072)', () => {
    for (let d = 0; d < 7; d++) {
      const day = addDays('2026-09-28', d); // Mon 28 Sep … Sun 4 Oct
      for (let weekStart = 1; weekStart <= 7; weekStart++) {
        const at = `${day}, week start ${weekStart}`;
        const item = completionAt('Plan /Do date ', 14, properties, [], { today: day, weekStart })?.items.find((i) => i.label === 'Next week');
        expect(item?.hint, at).toBe(formatDayDate(startOfNextWeek(day, weekStart), day));
        const typed = `Plan /Do date ${item?.insert ?? ''}`;
        expect(parseQuickEntry(typed, { properties, today: day, weekStart }).values.do_date, at).toBe(startOfNextWeek(day, weekStart));
      }
    }
  });
});
