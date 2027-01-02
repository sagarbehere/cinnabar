// [CMD-60] A repeat in quick entry (ADR 204 decision 19): at the end, tried before a date at each place, the longest that
// reads; a time at its end; `/repeat` anywhere; once per entry; kept as text like any part.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORKDAYS } from './repeat-rule';
import { completionItems } from './completion';
import { parseQuickEntry, quickTaskFields, type QuickEntryContext } from './quick-entry';

const today = '2026-09-30'; // a Wednesday
const ctx: QuickEntryContext = { properties: [], today, weekStart: 1 };
const parse = (text: string, literal?: QuickEntryContext['literal']) =>
  parseQuickEntry(text, { ...ctx, ...(literal ? { literal } : {}) });
const read = (text: string) => {
  const q = parse(text);
  return { title: q.title, repeat: q.values.repeat, do: q.values.do_date };
};
const tinted = (text: string) => parse(text).spans.map((s) => text.slice(s.start, s.end));

describe('a repeat at the end', () => {
  it('[CMD-60] [CMD-38] a repeat phrase at the end is a piece, tinted whole, its text kept as typed for the task to read', () => {
    expect(read('Call mum every mon')).toEqual({
      title: 'Call mum',
      repeat: { phrase: 'every mon', time: null },
      do: undefined,
    });
    expect(tinted('Call mum every mon')).toEqual(['every mon']);
    expect(read('Water plants every mon, wed and fri.').repeat).toEqual({
      phrase: 'every mon, wed and fri',
      time: null,
    }); // its commas kept, the full stop dropped
    expect(read('Review every 2 weeks on tue after done from due').repeat?.phrase).toBe(
      'every 2 weeks on tue after done from due',
    );
  });

  it('[CMD-60] the longest that reads, tried before a date: "until 31 dec" ends the repeat, not the title', () => {
    expect(read('Call mum every mon until 31 dec')).toEqual({
      title: 'Call mum',
      repeat: { phrase: 'every mon until 31 dec', time: null },
      do: undefined,
    });
    expect(read('Gym every day 10 times').repeat?.phrase).toBe('every day 10 times');
  });

  it('[CMD-60] a time at the end of the repeat is the time of the date it repeats; a bare hour is no time, so all of it is title', () => {
    expect(read('Call mum every mon 5pm')).toEqual({
      title: 'Call mum',
      repeat: { phrase: 'every mon', time: '17:00' },
      do: undefined,
    });
    expect(read('Standup every weekday at 9:30').repeat).toEqual({ phrase: 'every weekday', time: '09:30' }); // as typed: the rule is made when the task is
    expect(read('Pay rent every mon until fri 5pm').repeat).toEqual({ phrase: 'every mon until fri', time: '17:00' }); // until Friday, at 17:00
    expect(read('Call mum every mon 5 p.m.').repeat).toEqual({ phrase: 'every mon', time: '17:00' });
    expect(read('Call mum every mon at 4')).toEqual({
      title: 'Call mum every mon at 4',
      repeat: undefined,
      do: undefined,
    });
  });

  it('[CMD-60] [CMD-38] with a date before it: the date is the do date, and the repeat is read with it later (its day: Fridays)', () => {
    expect(read('Water plants fri every week')).toEqual({
      title: 'Water plants',
      repeat: { phrase: 'every week', time: null },
      do: '2026-10-02',
    });
    expect(read('Pay bills due fri every week')).toMatchObject({
      title: 'Pay bills',
      repeat: { phrase: 'every week', time: null },
    });
    expect(parse('Pay bills due fri every week').values.due_date).toBe('2026-10-02');
  });

  it('[CMD-60] words that aren’t a repeat stay title text, and stop the reading ([CMD-38])', () => {
    expect(read('Read every book')).toEqual({ title: 'Read every book', repeat: undefined, do: undefined });
    expect(read('Call mum every fortnight')).toEqual({
      title: 'Call mum every fortnight',
      repeat: undefined,
      do: undefined,
    });
  });
});

describe('a repeat at the start (ADR 268)', () => {
  it('[CMD-60] [CMD-38] the longest from `every` that reads, with its time and its commas; the rest is the title', () => {
    expect(read('every mon take out trash')).toEqual({
      title: 'take out trash',
      repeat: { phrase: 'every mon', time: null },
      do: undefined,
    });
    expect(read('Every weekday at 9:30, standup')).toMatchObject({
      title: 'standup',
      repeat: { time: '09:30' },
    });
    expect(read('every mon, wed and fri gym').repeat?.phrase).toBe('every mon, wed and fri');
    expect(tinted('every mon until 31 dec call mum')).toEqual(['every mon until 31 dec']);
    expect(read('fri every week water plants')).toEqual({
      title: 'water plants',
      repeat: { phrase: 'every week', time: null },
      do: '2026-10-02',
    });
  });

  it('[CMD-60] [CMD-39] a small word after it is the title’s, after `/repeat` too; `from due` is its own', () => {
    expect(read('every mon 5pm at the gym')).toMatchObject({
      title: 'at the gym',
      repeat: { phrase: 'every mon', time: '17:00' },
    });
    expect(read('every mon until 31 dec on Zoom').title).toBe('on Zoom');
    expect(read('/repeat mon 5pm at the gym').title).toBe('at the gym');
    expect(read('every month on the 1st from due pay rent')).toMatchObject({
      title: 'pay rent',
      repeat: { phrase: 'every month on the 1st from due' },
    });
    expect(read('/repeat mon every day counts')).toMatchObject({
      title: 'every day counts',
      repeat: { phrase: 'every mon' },
    });
  });

  it('[CMD-60] words that aren’t a repeat stay title text; a later repeat wins; none is read in a done task’s row', () => {
    expect(read('Every book on the shelf').title).toBe('Every book on the shelf');
    expect(read('every mon gym every tue')).toMatchObject({ title: 'every mon gym', repeat: { phrase: 'every tue' } });
    expect(parseQuickEntry('every mon gym', { ...ctx, noRepeat: true }).title).toBe('every mon gym');
  });
});

describe('`/repeat` anywhere', () => {
  it('[CMD-60] [CMD-37] `/repeat` and `/repeats` take a phrase after them, `every` optional, the longest that reads', () => {
    expect(read('/repeat mon and thu call mum')).toEqual({
      title: 'call mum',
      repeat: { phrase: 'every mon and thu', time: null },
      do: undefined,
    });
    expect(read('Call mum /repeats every day at 9:00 #family').repeat).toEqual({ phrase: 'every day', time: '09:00' });
    expect(tinted('Call mum /repeat every mon please')).toEqual(['/repeat every mon']);
  });

  it('[CMD-60] [UI-68] `/repeat` with no phrase yet is tinted but sets nothing', () => {
    const q = parse('Call mum /repeat');
    expect(q.values.repeat).toBeUndefined();
    expect(q.spans).toEqual([{ start: 9, end: 16, field: 'repeats', counts: false }]);
  });
});

describe('once per entry, and kept as text', () => {
  it('[CMD-60] [CMD-40] a repeat written twice counts once: the rightmost; the other is title text', () => {
    expect(read('Call mum every day /repeat every mon')).toEqual({
      title: 'Call mum every day',
      repeat: { phrase: 'every mon', time: null },
      do: undefined,
    });
    expect(read('/repeat every day Call mum every mon')).toEqual({
      title: '/repeat every day Call mum',
      repeat: { phrase: 'every mon', time: null },
      do: undefined,
    });
  });

  it('[CMD-60] [CMD-41] a repeat kept as text is title text, and stops the reading there', () => {
    const text = 'Call mum every mon tomorrow';
    const start = text.indexOf('every');
    expect(parseQuickEntry(text, { ...ctx, literal: [{ start, end: start + 'every mon'.length }] }).title).toBe(
      'Call mum every mon',
    );
  });

  it('[CMD-60] a new task’s fields carry the repeat', () => {
    expect(quickTaskFields(parse('Call mum every mon 5pm').values)).toEqual({
      repeat: { phrase: 'every mon', time: '17:00' },
    });
  });
});

describe('completion', () => {
  it('[CMD-43] [CMD-60] `/` offers Repeats; after `/repeat ` the picker’s suggestions from today, narrowed by what’s typed', () => {
    const fields = completionItems('Call mum /rep', 13, { properties: [], tags: [] });
    expect(fields?.items.map((i) => i.label)).toEqual(['Repeats']);
    const dates = { today, weekStart: 1, workdays: DEFAULT_WORKDAYS };
    const all = completionItems('Call mum /repeat ', 17, { properties: [], tags: [], dates });
    expect(all?.items.map((i) => i.label)).toEqual([
      'Every day',
      'Every workday',
      'Every Wed',
      'Every month on the last day',
      'Every month on the last Wed',
      'Every year on 30 Sep',
      'Every year on the last Wed of Sep',
      'Every month on the last workday',
    ]);
    expect(all?.items[2]?.insert).toBe('every Wed ');
    for (const day of ['2026-10-31', '2027-02-28', '2026-10-29']) {
      // a month's last day, its 5th weekday, a 5th Thursday
      for (const item of completionItems('Call mum /repeat ', 17, {
        properties: [],
        tags: [],
        dates: { today: day, weekStart: 1, workdays: DEFAULT_WORKDAYS },
      })?.items ?? []) {
        const back = parseQuickEntry(`Call mum /repeat ${item.insert}`, { ...ctx, today: day }).values.repeat;
        expect(back?.phrase, item.label).toBe(item.insert.trim()); // [CMD-43] a list only inserts text: it reads back as typed
      }
    }
    const narrowed = completionItems('Call mum /repeat work', 21, { properties: [], tags: [], dates });
    expect(narrowed?.items.map((i) => i.label)).toEqual(['Every workday', 'Every month on the last workday']);
  });
});
