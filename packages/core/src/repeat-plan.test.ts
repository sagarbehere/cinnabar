// [DATA-53] What a repeat set would do, before it is written: the preview's dates (ADR 204 decisions 4, 6 and 12).
import { describe, expect, it } from 'vitest';
import { recurrenceText } from './recurrence';
import { repeatPlan } from './repeat-plan';
import { subjectOfView } from './series-state';
import { fixedClock } from './testing';

const clock = fixedClock(); // Sun 27 Sep 2026
/** A task as `tasks_v` reads it, its own do date `do`. */
const task = (o: { do: string; recurrence?: string; done?: number }) => subjectOfView({
  title: 'Water plants', status: 'open', do_date: o.do, do_date__own: o.do, recurrence: o.recurrence ?? null, repeat_done: o.done ?? 0,
});
const preview = (s: ReturnType<typeof task>, phrase: string) => {
  const p = repeatPlan(s, phrase, { clock, weekStart: 1 });
  return p.ok && !p.same ? p.occurrences : p;
};

describe('a repeat’s preview', () => {
  it('[DATA-53] the first three occurrences on schedule, no more than COUNT leaves; after done, the first alone (review F4 of ac2b45f)', () => {
    expect(preview(task({ do: '2026-10-05' }), 'every mon')).toEqual(['2026-10-05', '2026-10-12', '2026-10-19']);
    expect(preview(task({ do: '2026-10-05' }), 'every mon 2 times')).toEqual(['2026-10-05', '2026-10-12']);
    expect(preview(task({ do: '2026-10-05' }), 'every mon after done')).toEqual(['2026-10-05']);
    const twoOfThree = task({ do: '2026-10-05', recurrence: recurrenceText('FREQ=WEEKLY;WKST=MO;BYDAY=MO;COUNT=3', 'schedule', 'do'), done: 2 });
    expect(preview(twoOfThree, 'every tue 3 times')).toEqual(['2026-10-06']); // the count kept: one left
    expect(preview(task({ do: '2026-10-05' }), 'every mon until 12 oct')).toEqual(['2026-10-05', '2026-10-12']);
  });
});
