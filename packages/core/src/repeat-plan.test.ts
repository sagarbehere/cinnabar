// [DATA-53] What a repeat set would do, before it is written: the preview's dates (ADR 204 decisions 4, 6 and 12).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ruleArb } from './arbitraries';
import { formatRepeat } from './repeat-phrase';
import { recurrenceText } from './recurrence';
import { repeatPlan } from './repeat-plan';
import { DEFAULT_WORKDAYS, writeRule } from './repeat-rule';
import { seriesState, subjectOfView } from './series-state';
import { fixedClock } from './testing';

const clock = fixedClock(); // Sun 27 Sep 2026
/** A task as `tasks_v` reads it, its own do date `do`. */
const task = (o: { do: string; recurrence?: string; done?: number }) =>
  subjectOfView({
    title: 'Water plants',
    status: 'open',
    do_date: o.do,
    do_date__own: o.do,
    recurrence: o.recurrence ?? null,
    repeat_done: o.done ?? 0,
  });
const preview = (s: ReturnType<typeof task>, phrase: string) => {
  const p = repeatPlan(s, phrase, { clock, weekStart: 1, workdays: DEFAULT_WORKDAYS });
  return p.ok && !p.same ? p.occurrences : p;
};

describe('a repeat’s preview', () => {
  it('[DATA-53] the first three occurrences on schedule, no more than COUNT leaves; after done, the first alone (review F4 of ac2b45f)', () => {
    expect(preview(task({ do: '2026-10-05' }), 'every mon')).toEqual(['2026-10-05', '2026-10-12', '2026-10-19']);
    expect(preview(task({ do: '2026-10-05' }), 'every mon 2 times')).toEqual(['2026-10-05', '2026-10-12']);
    expect(preview(task({ do: '2026-10-05' }), 'every mon after done')).toEqual(['2026-10-05']);
    const twoOfThree = task({
      do: '2026-10-05',
      recurrence: recurrenceText('FREQ=WEEKLY;WKST=MO;BYDAY=MO;COUNT=3', 'schedule', 'do'),
      done: 2,
    });
    expect(preview(twoOfThree, 'every tue 3 times')).toEqual(['2026-10-06']); // the count kept: one left
    expect(preview(task({ do: '2026-10-05' }), 'every mon until 12 oct')).toEqual(['2026-10-05', '2026-10-12']);
  });
});

describe('a repeat that would end at its first completion (R-458, D152)', () => {
  it('[DATA-53] one with no end and no second date in ten years is refused, naming why; an end date or a count may stop it sooner', () => {
    for (const phrase of [
      'every 11 years',
      'every 600 weeks on fri',
      'every 999 months on the 1st',
      'every 11 years after done',
      'every 600 weeks on fri after done',
    ]) {
      expect(preview(task({ do: '2026-10-05' }), phrase), phrase).toMatchObject({
        ok: false,
        problem: expect.stringMatching(/has no date in the ten years after its first\.$/),
      });
    }
    expect(preview(task({ do: '2026-10-05' }), 'every 10 years')).toHaveLength(3); // 2036 is within the horizon
    // what the refusal saves from: stored anyway (synced, imported), completed on its first date, it is its last
    for (const [rule, from] of [
      ['FREQ=YEARLY;INTERVAL=11;BYMONTH=10;BYMONTHDAY=5', 'schedule'],
      ['FREQ=YEARLY;INTERVAL=11;BYMONTH=10;BYMONTHDAY=5', 'completion'],
    ] as const) {
      expect(
        seriesState(task({ do: '2026-10-05', recurrence: recurrenceText(rule, from, 'do') }), fixedClock('2026-10-05'))
          .kind,
        `${rule} ${from}`,
      ).toBe('last');
    }
    expect(preview(task({ do: '2026-10-05' }), 'every 11 years 1 times')).toEqual(['2026-10-05']); // a count of one ends there by its own end
  });

  it('[DATA-53] over the closed rule set, on schedule or counted from completion: every repeat with no end that is accepted has a second occurrence, completed on its first date', () => {
    fc.assert(
      fc.property(
        ruleArb.filter((r) => r.end === null),
        fc.constantFrom('schedule', 'completion'),
        (rule, from) => {
          const phrase = formatRepeat({ rule, from, anchor: null }, DEFAULT_WORKDAYS);
          const p = repeatPlan(task({ do: '2026-10-05' }), phrase, {
            clock,
            weekStart:
              rule.freq === 'weekly' ? ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].indexOf(rule.weekStart) + 1 : 1,
            workdays: DEFAULT_WORKDAYS,
          });
          if (!p.ok || p.same) return;
          // completed on its first date, as completing it then would (seriesState, review F1 of 4b26d7c): it moves on, not its last
          const stored = task({
            do: p.first,
            recurrence: recurrenceText(writeRule(p.repeat.rule), p.repeat.from, p.repeat.anchor),
          });
          expect(seriesState(stored, fixedClock(p.first)).kind, phrase).toBe('moves');
        },
      ),
      { numRuns: 300 },
    );
  });
});
