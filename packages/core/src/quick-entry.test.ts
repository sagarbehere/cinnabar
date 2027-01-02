import { describe, expect, it } from 'vitest';
import {
  assemble,
  markers,
  NO_TITLE_TEXT,
  parseQuickEntry,
  quickFields,
  quickMarker,
  quickTaskFields,
  type QuickEntryContext,
} from './quick-entry';
import { repeatPlanInputs } from './typed-tasks';
import { endPieces } from './quick-end-pieces';
import { scan } from './quick-scan';
import { fixtureDefs, NOT_TIMES, propertyDef, WRITTEN_TIMES } from './testing';
import { dateEditValue } from './date-group';

// The fixture's properties, with a two-word option for Context, and one field of each other type.
const properties = fixtureDefs(
  propertyDef('context', 'Context', 'multi_select', ['Laptop', 'Phone', 'Next door'], 'a3'),
  propertyDef('urgent', 'Urgent', 'boolean', [], 'b1'),
  propertyDef('points', 'Points', 'number', [], 'b2'),
  propertyDef('review', 'Review', 'date', [], 'b3'),
);
const today = '2026-09-30'; // a Wednesday
const ctx: QuickEntryContext = { properties, today, weekStart: 1 };
const parse = (text: string, literal?: QuickEntryContext['literal']) =>
  parseQuickEntry(text, { ...ctx, ...(literal ? { literal } : {}) });
const tinted = (text: string) => parse(text).spans.map((s) => text.slice(s.start, s.end));

describe('quick entry: title and fields', () => {
  it('[CMD-36] the title is the text without the recognised parts', () => {
    const r = parse('Call mum about the insurance #calls tomorrow due fri');
    expect(r.title).toBe('Call mum about the insurance');
    expect(r.values).toEqual({ tags: ['calls'], props: {}, do_date: '2026-10-01', due_date: '2026-10-02' });
  });
  it('[CMD-36] plain text is just a title', () => {
    expect(parse('Buy milk')).toEqual({ title: 'Buy milk', values: { tags: [], props: {} }, spans: [] });
  });
  it('[CMD-36] nothing left for the title gives an empty title, which the summary line words', () => {
    expect(parse('#calls tomorrow').title).toBe('');
    expect(parse('Someday').title).toBe('');
    expect(NO_TITLE_TEXT).toBe('Needs a title');
  });
});

describe('quick entry: markers anywhere', () => {
  it('[CMD-37] #tag anywhere, several, normalised', () => {
    const r = parse('Email #Work the report #home');
    expect(r.title).toBe('Email the report');
    expect(r.values.tags).toEqual(['work', 'home']);
  });
  it('[CMD-37] a # that isn’t a tag stays text', () => {
    expect(parse('Fix issue # and #a&b').title).toBe('Fix issue # and #a&b');
  });
  it('[CMD-37] /field value anywhere, by name or key, any case', () => {
    const p1 = 'o-p1';
    expect(parse('Fix the gutter /priority p1 soon').values.props).toEqual({ priority: p1 });
    expect(parse('Fix the gutter /priority p1 soon').title).toBe('Fix the gutter soon');
    expect(parse('Ask /Waiting On Ravi about it').values.props).toEqual({ waiting_on: 'Ravi' });
    expect(parse('Ask /waiting_on Ravi about it').values.props).toEqual({ waiting_on: 'Ravi' });
    expect(parse('Plan /do fri the trip').values.do_date).toBe('2026-10-02');
    expect(parse('Plan /deadline next fri the trip').values.deadline).toBe('2026-10-09');
    expect(parse('Plan /tag travel trip').values.tags).toEqual(['travel']);
  });

  it('[CMD-37] each built-in’s marker, as Settings → Properties shows it (`quickMarker`), is one quick entry reads: typed with a value, it sets that field (R-484)', () => {
    const typed: Record<string, string> = { date: 'fri', tags: 'travel', yes: '', repeat: 'every day' };
    const builtins = quickFields([]);
    expect(builtins.length).toBeGreaterThan(0);
    for (const f of builtins) {
      const said = parse(`Plan ${quickMarker(f.key) ?? '(none)'} ${typed[f.kind] ?? ''}`.trim());
      const held =
        f.kind === 'repeat' ? said.values.repeat : (said.values as unknown as Record<string, unknown>)[f.key]; // a repeat is held as typed ([CMD-60])
      expect([f.key, held !== undefined]).toEqual([f.key, true]);
    }
    expect(quickMarker('title')).toBeUndefined(); // quick entry doesn't set it
  });
  it('[CMD-37] Inbox and Someday take no value; a yes/no property alone means yes', () => {
    expect(parse('Learn piano /someday later').values).toMatchObject({ someday: true });
    expect(parse('Learn piano /someday later').title).toBe('Learn piano later');
    expect(parse('Pay /urgent the fine').values.props).toEqual({ urgent: true });
    expect(parse('Pay /urgent no the fine').values.props).toEqual({ urgent: false });
  });
  it('[CMD-37] a /field without a valid value stays text, tinted but not counted', () => {
    const r = parse('Fix the gutter /priority P9');
    expect(r.title).toBe('Fix the gutter /priority P9');
    expect(r.values.props).toEqual({});
    expect(r.spans).toEqual([{ start: 15, end: 24, field: 'priority', counts: false }]);
    expect(parse('Go /nowhere fast').spans).toEqual([]);
  });
});

describe('quick entry: words at the end', () => {
  it('[CMD-38] a date phrase at the end is the do date; in the middle it is title text', () => {
    expect(parse('Call mum tomorrow').values.do_date).toBe('2026-10-01');
    expect(parse('Call tomorrow mum')).toMatchObject({ title: 'Call tomorrow mum', values: { tags: [], props: {} } });
    expect(parse('Pay May rent').title).toBe('Pay May rent');
    expect(parse('Plan trip next fri').values.do_date).toBe('2026-10-09');
    expect(parse('Plan trip day after tomorrow').values.do_date).toBe('2026-10-02');
  });
  it('[CMD-38] due, deadline, tag, inbox, someday and property names at the end', () => {
    const r = parse('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.');
    expect(r.title).toBe('Fix the gutter');
    expect(r.values).toEqual({ tags: ['home'], deadline: '2026-10-15', props: { priority: 'o-p1', estimate: 60 } });
    expect(tinted('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.')).toEqual([
      'estimate 1 hour',
      'priority P1',
      'tag home',
      'deadline October 15',
    ]);
    expect(parse('Sort photos someday').values.someday).toBe(true);
    expect(parse('Sort photos inbox').values.inbox).toBe(true);
    expect(parse('Chase invoice waiting on Ravi').values.props).toEqual({ waiting_on: 'Ravi' });
    expect(parse('Chase invoice due tomorrow').values).toMatchObject({ due_date: '2026-10-01' });
    expect(parse('Chase invoice due tomorrow').values.do_date).toBeUndefined();
  });
  it('[CMD-38] markers at the end are passed over', () => {
    const r = parse('Call mum tomorrow #calls');
    expect(r.title).toBe('Call mum');
    expect(r.values).toMatchObject({ do_date: '2026-10-01', tags: ['calls'] });
  });
  it('[CMD-38] the first piece that isn’t recognised stops the reading', () => {
    const r = parse('Call mum tomorrow about the tag home');
    expect(r.title).toBe('Call mum tomorrow about the');
    expect(r.values.do_date).toBeUndefined();
  });
  it('[CMD-38] case doesn’t matter; a full stop or comma is ignored', () => {
    expect(parse('Call mum, Tomorrow.')).toMatchObject({ title: 'Call mum', values: { do_date: '2026-10-01' } });
    expect(parse('Buy milk.').title).toBe('Buy milk.');
    expect(parse('Ring Ravi PRIORITY p2,').values.props).toEqual({ priority: 'o-p2' });
  });
  it('[CMD-38] a written time right after a do date, due date or deadline is its time; a bare hour stays in the title; a time alone sets nothing', () => {
    expect(parse('Call mum tomorrow 5pm')).toMatchObject({
      title: 'Call mum',
      values: { do_date: '2026-10-01', do_time: '17:00' },
    });
    expect(parse('Call mum fri at 9:30')).toMatchObject({
      title: 'Call mum',
      values: { do_date: '2026-10-02', do_time: '09:30' },
    });
    expect(parse('Call mum due fri 5 pm')).toMatchObject({
      title: 'Call mum',
      values: { due_date: '2026-10-02', due_time: '17:00' },
    });
    expect(parse('File taxes deadline oct 5 17:00')).toMatchObject({
      title: 'File taxes',
      values: { deadline: '2026-10-05', deadline_time: '17:00' },
    });
    expect(parse('Call mum /due fri noon #home')).toMatchObject({
      title: 'Call mum',
      values: { due_date: '2026-10-02', due_time: '12:00', tags: ['home'] },
    });
    // A bare hour isn't a time, so the reading stops there ([CMD-38]): the whole entry is the title.
    expect(parse('Call mum tomorrow at 4')).toMatchObject({
      title: 'Call mum tomorrow at 4',
      values: { tags: [], props: {} },
    });
    expect(parse('Call at 5pm')).toMatchObject({ title: 'Call at 5pm', values: { tags: [], props: {} } });
    expect(parse('Standup tomorrow 5pm #work').values).toMatchObject({ do_date: '2026-10-01', do_time: '17:00' });
    // A new task gets each time with its date.
    expect(quickTaskFields(parse('Call mum due fri 5 pm').values)).toMatchObject({
      due_date: '2026-10-02',
      due_time: '17:00',
    });
  });
  it('[CMD-38] [CMD-21] R-389: quick entry reads a time as the picker’s line does, each written form; a built-in date followed by a time that can’t be stops the reading', () => {
    // the forms dates.test.ts reads as a time alone, after a date
    for (const [typed, time] of WRITTEN_TIMES) {
      expect(parse(`Call fri ${typed}`), typed).toMatchObject({
        title: 'Call',
        values: { do_date: '2026-10-02', do_time: time },
      });
    }
    for (const no of NOT_TIMES)
      expect(parse(`Call fri ${no}`), no).toMatchObject({ title: `Call fri ${no}`, values: { tags: [], props: {} } });
    expect(parse('Dictated: call the bank fri 5 p.m.')).toMatchObject({
      title: 'Dictated: call the bank',
      values: { do_date: '2026-10-02', do_time: '17:00' },
    });
  });
  it('[CMD-38] [CMD-39] [PROP-27] a date property’s value takes the time after its date, after its marker and at the end alike', () => {
    const review = { review: dateEditValue({ date: '2026-10-02', time: '17:00' }) };
    expect(parse('Check roof /review fri 5pm')).toMatchObject({ title: 'Check roof', values: { props: review } });
    expect(parse('Check roof review fri 5pm')).toMatchObject({ title: 'Check roof', values: { props: review } });
    expect(parse('Check roof review fri 5pm').values).not.toHaveProperty('do_date');
    expect(parse('Check roof review fri')).toMatchObject({
      title: 'Check roof',
      values: { props: { review: '2026-10-02' } },
    });
  });
});

describe('quick entry: dates at the start (ADR 268)', () => {
  it('[CMD-38] a date phrase at the start is the do date, with a comma after it or none', () => {
    for (const [text, do_date] of [
      ['tomorrow, buy milk', '2026-10-01'],
      ['Tomorrow buy milk', '2026-10-01'],
      ['friday buy milk', '2026-10-02'],
      ['on friday buy milk', '2026-10-02'],
      ['oct 5 buy milk', '2026-10-05'],
      ['in 3 days buy milk', '2026-10-03'],
      ['next week buy milk', '2026-10-05'],
      ['day after tomorrow buy milk', '2026-10-02'],
    ] as const)
      expect(parse(text), text).toMatchObject({ title: 'buy milk', values: { do_date } });
    expect(tinted('tomorrow, buy milk')).toEqual(['tomorrow']);
  });
  it('[CMD-38] due, deadline and times at the start, several pieces, markers passed over', () => {
    expect(parse('due fri 5pm pay rent')).toMatchObject({
      title: 'pay rent',
      values: { due_date: '2026-10-02', due_time: '17:00' },
    });
    expect(parse('#home tomorrow due fri, deadline oct 5 pay rent')).toMatchObject({
      title: 'pay rent',
      values: { tags: ['home'], do_date: '2026-10-01', due_date: '2026-10-02', deadline: '2026-10-05' },
    });
    expect(parse('tomorrow pay rent due fri')).toMatchObject({
      title: 'pay rent',
      values: { do_date: '2026-10-01', due_date: '2026-10-02' },
    });
    // a bare hour is no time ([CMD-21]), and stays
    expect(parse('tomorrow at 4 call mum')).toMatchObject({
      title: 'at 4 call mum',
      values: { do_date: '2026-10-01' },
    });
  });
  it('[CMD-38] what names no day there is title text, a month alone or a length of time; so are the words only the end reads', () => {
    for (const text of [
      'May rent',
      'March 2027 invoices',
      'September plans',
      '3 days of meals',
      'A day at the zoo',
      '2 weeks notice letter',
      '3d printer filament',
      '2 yr warranty',
      '3 days before trip pack',
      'last day of school gift',
      'this month invoices',
      'next year plans',
      'next quarter plan',
      'Morning run',
      'Weekend bag',
      '1/2 cup sugar',
      '3/4 plywood',
      '24/7 support',
      'Monday - Friday schedule',
      'Monday to friday schedule',
      'may 5 - 7 conference',
      'Mon-Fri: office hours',
      'Mon - Fri: office hours',
      'Oct 5-8: trip',
      'Monday — Friday schedule',
      'every mon - fri gym',
      '5pm call mum',
      'Inbox cleanup',
      'Someday list',
      'tag home things',
      'priority P1 bugs',
    ])
      expect(parse(text), text).toEqual({ title: text, values: { tags: [], props: {} }, spans: [] });
    for (const when of [
      'next month',
      'this weekend',
      'in 2 weeks',
      '2 weeks from now',
      'friday next week',
      'tonight',
      'this morning',
      'this afternoon',
      'this evening',
    ])
      expect(parse(`${when} pay rent`), when).toMatchObject({
        title: 'pay rent',
        values: { do_date: parse(`x ${when}`).values.do_date },
      });
    expect(parse('this evening pay rent').values.do_date).toBe(today);
    expect(parse('may 5 pay rent')).toMatchObject({ title: 'pay rent', values: { do_date: '2027-05-05' } });
    expect(parse('Pay rent for May').values).toEqual(parse('x May').values); // at the end as before
    expect(parse('x May').values.do_date).toBe('2027-05-01');
  });
  it('[CMD-39] a date read forward leaves a small word after it to the title, at the start and after a marker', () => {
    expect(parse('Friday at Bob’s')).toMatchObject({ title: 'at Bob’s', values: { do_date: '2026-10-02' } });
    expect(parse('lunch /do fri at the gym')).toMatchObject({
      title: 'lunch at the gym',
      values: { do_date: '2026-10-02' },
    });
    expect(parse('/do fri due mon pay rent')).toMatchObject({
      title: 'pay rent',
      values: { do_date: '2026-10-02', due_date: '2026-10-05' },
    });
  });
  it('[CMD-38] a colon or a dash after a piece at the start goes with it, untinted', () => {
    for (const text of ['tomorrow: buy milk', 'tomorrow - buy milk', 'Tomorrow – buy milk', 'tomorrow- buy milk'])
      expect(parse(text), text).toMatchObject({ title: 'buy milk', values: { do_date: '2026-10-01' } });
    expect(tinted('tomorrow: buy milk')).toEqual(['tomorrow']);
    expect(tinted('tomorrow - buy milk')).toEqual(['tomorrow']);
    expect(parse('tomorrow 5pm: call mum')).toMatchObject({ title: 'call mum', values: { do_time: '17:00' } });
    expect(parse('due fri: pay rent')).toMatchObject({ title: 'pay rent', values: { due_date: '2026-10-02' } });
    expect(parse('every mon 5pm: gym').values.repeat).toEqual({ phrase: 'every mon', time: '17:00' });
    expect(parse('fri 10pm - 2am party')).toMatchObject({ title: 'party', values: { do_time: '22:00' } }); // one day's
    expect(parse('tomorrow:').title).toBe(''); // as it is typed
    // a mark later in the text is the title's
    expect(parse('friday team meeting: agenda').title).toBe('team meeting: agenda');
    expect(parse('tomorrow buy milk - oat').title).toBe('buy milk - oat');
    expect(parse('tomorrow - buy milk fri').title).toBe('tomorrow - buy milk'); // the later date wins, so all of it stays
  });
  it('[CMD-38] a fraction is read as a date with its year, after a word or marker naming the date, and at the end', () => {
    expect(parse('10/5/2026 pay rent')).toMatchObject({ title: 'pay rent', values: { do_date: '2026-10-05' } });
    expect(parse('due mon - fri report').values).toEqual(parse('report due mon - fri').values); // named, as at the end
    // the weekday it falls on says it is a date; another says it isn't
    expect(parse('mon 10/12 dentist')).toMatchObject({ title: 'dentist', values: { do_date: '2026-10-12' } });
    expect(parse('fri 10/16 5pm dinner')).toMatchObject({
      title: 'dinner',
      values: { do_date: '2026-10-16', do_time: '17:00' },
    });
    expect(parse('friday 1/2 price drinks')).toMatchObject({
      title: '1/2 price drinks',
      values: { do_date: '2026-10-02' },
    });
    expect(parse('due 10/5 pay rent')).toMatchObject({ title: 'pay rent', values: { due_date: '2026-10-05' } });
    expect(parse('/do 10/5 pay rent').values.do_date).toBe('2026-10-05');
    expect(parse('pay rent 10/5').values.do_date).toBe('2026-10-05');
  });
  it('[CMD-40] the rightmost date wins: one at the end, or a marker’s, leaves the start’s in the title', () => {
    expect(parse('Sunday roast fri')).toMatchObject({ title: 'Sunday roast', values: { do_date: '2026-10-02' } });
    // at the start, a second date is the title's, after a marker too
    expect(parse('/do fri sunday roast')).toMatchObject({ title: 'sunday roast', values: { do_date: '2026-10-02' } });
    expect(parse('tomorrow sun cream')).toMatchObject({ title: 'sun cream', values: { do_date: '2026-10-01' } });
    expect(parse('tomorrow pay /do fri rent')).toMatchObject({
      title: 'tomorrow pay rent',
      values: { do_date: '2026-10-02' },
    });
  });
  it('[CMD-41] kept as text, it stays in the title and stops the reading there', () => {
    expect(parse('Friday due mon drinks', [{ start: 0, end: 6 }])).toMatchObject({
      title: 'Friday due mon drinks',
      values: { tags: [], props: {} },
    });
  });
});

describe('quick entry: values', () => {
  it('[CMD-39] options by label, several words too', () => {
    expect(parse('Borrow a ladder context next door').values.props).toEqual({ context: ['o-next door'] });
    expect(parse('Borrow a ladder /context Next Door please').values.props).toEqual({ context: ['o-next door'] });
  });
  it('[CMD-39] numbers, durations, quoted text, yes/no, date properties', () => {
    expect(parse('Story points 3').values.props).toEqual({ points: 3 });
    expect(parse('Story points three').values.props).toEqual({});
    expect(parse('Write estimate 1h30m').values.props).toEqual({ estimate: 90 });
    expect(parse('Write estimate 90').values.props).toEqual({ estimate: 90 });
    expect(parse('Write estimate 1 hour 30 minutes').values.props).toEqual({ estimate: 90 });
    expect(parse('Chase /waiting_on "Ravi and Sue" soon').values.props).toEqual({ waiting_on: 'Ravi and Sue' });
    expect(parse('Chase waiting on "Ravi and Sue"').values.props).toEqual({ waiting_on: 'Ravi and Sue' });
    expect(parse('Chase waiting on Ravi Sue').title).toBe('Chase waiting on Ravi Sue');
    expect(parse('Pay fine urgent yes').values.props).toEqual({ urgent: true });
    expect(parse('Pay fine urgent').title).toBe('Pay fine urgent');
    expect(parse('Check roof review next mon').values.props).toEqual({ review: '2026-10-05' });
  });
});

describe('quick entry: twice, kept as text', () => {
  it('[CMD-40] the rightmost counts; the other stays title text', () => {
    expect(parse('Call mum tomorrow /do fri')).toMatchObject({
      title: 'Call mum tomorrow',
      values: { do_date: '2026-10-02' },
    });
    expect(parse('Call /do fri mum tomorrow')).toMatchObject({
      title: 'Call /do fri mum',
      values: { do_date: '2026-10-01' },
    });
    expect(parse('Fix /priority P1 priority P2').values.props).toEqual({ priority: 'o-p2' });
    expect(parse('Fix /priority P1 priority P2').title).toBe('Fix /priority P1');
  });
  it('[CMD-40] tags and multi-select options add up', () => {
    expect(parse('Pack #trip #home tag bags').values.tags).toEqual(['trip', 'home', 'bags']);
    expect(parse('Charge /context laptop context phone').values.props).toEqual({ context: ['o-laptop', 'o-phone'] });
  });
  it('[CMD-41] a part kept as text isn’t recognised, and stops the reading at the end', () => {
    const text = 'Pay rent for May';
    expect(parse(text).values.do_date).toBeDefined();
    expect(parse(text, [{ start: 13, end: 16 }])).toMatchObject({ title: 'Pay rent for May', spans: [] });
    expect(parse('Pay rent for May #home', [{ start: 13, end: 16 }]).values).toEqual({ tags: ['home'], props: {} });
    expect(parse('Tag #home now', [{ start: 4, end: 9 }]).title).toBe('Tag #home now');
  });
});

describe('quick entry: fields', () => {
  it('[CMD-43] built-ins first, then properties in Settings order', () => {
    const names = quickFields([...properties].reverse()).map((f) => f.name);
    expect(names.slice(0, 7)).toEqual(['Do date', 'Due date', 'Deadline', 'Tags', 'Inbox', 'Someday', 'Repeats']);
    expect(names.slice(7)).toEqual([
      'Priority',
      'Energy',
      'Estimate',
      'Context',
      'Waiting on',
      'Urgent',
      'Points',
      'Review',
    ]);
  });
});

describe('the three stages (R-155)', () => {
  it('[CMD-37] [CMD-38] [CMD-40] markers anywhere; the words at the end, back to the first that isn’t one; then the result', () => {
    const s = scan('call mum #family /urgent tomorrow', ctx);
    const marked = markers(s);
    expect(marked.map((m) => [m.i, m.j, m.field, m.value])).toEqual([
      [2, 3, 'tags', 'family'],
      [3, 4, 'urgent', true],
    ]); // `/urgent tomorrow`: a yes/no takes yes or no
    const { start, end, counted } = endPieces(s, marked);
    expect(start).toEqual([]);
    expect(end.map((p) => [p.i, p.j, p.field, p.value])).toEqual([
      [4, 5, 'do_date', { date: '2026-10-01', time: null, dated: true }],
    ]); // a built-in date's value is a typed date
    expect(counted.size).toBe(3);
    expect(assemble(s, { marked, start, end, counted })).toEqual(parse('call mum #family /urgent tomorrow'));
    expect(assemble(s, { marked, start, end, counted }).title).toBe('call mum');
  });
});

describe('what a typed repeat’s preview is worked out from (R-468)', () => {
  it('[UI-68] [CMD-60] the dates, times, flags and repeat typed and the tints removed; not the tags or properties; nothing without a repeat', () => {
    const base = {
      tags: [],
      props: {},
      repeat: { phrase: 'every mon', time: null },
      do_date: '2026-11-16',
      do_time: '09:00',
      someday: true,
    };
    const inputs = repeatPlanInputs(base, undefined);
    expect(inputs).toEqual({
      values: { repeat: base.repeat, do_date: '2026-11-16', do_time: '09:00', someday: true },
      clear: undefined,
    });
    expect(repeatPlanInputs({ ...base, tags: ['work'], props: { size: 3 } }, undefined)).toEqual(inputs); // the plan doesn't read them
    expect(repeatPlanInputs({ ...base, due_date: '2026-11-20' }, undefined)).not.toEqual(inputs);
    expect(repeatPlanInputs(base, { fields: ['do_date'] })).not.toEqual(inputs);
    expect(repeatPlanInputs({ tags: [], props: {}, do_date: '2026-11-16' }, undefined)).toBeNull();
  });
});
