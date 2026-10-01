import { describe, expect, it } from 'vitest';
import type { PropertyDef } from './query';
import { parseDuration } from './dates';
import { parseQuickEntry, quickFields, type QuickEntryContext } from './quick-entry';

const prop = (key: string, name: string, type: PropertyDef['type'], options: string[] = [], order = key): PropertyDef => ({
  id: `p-${key}`, key, name, type, options: options.map((label) => ({ id: `o-${key}-${label}`, label })),
  default_value: null, show_as_chip: false, inherited: false, order_key: order,
});
const properties = [
  prop('priority', 'Priority', 'select', ['P1', 'P2', 'P3', 'P4'], 'a'),
  prop('estimate', 'Estimate', 'duration', [], 'b'),
  prop('context', 'Context', 'multi_select', ['Laptop', 'Phone', 'Next door'], 'c'),
  prop('waiting_on', 'Waiting on', 'text', [], 'd'),
  prop('urgent', 'Urgent', 'boolean', [], 'e'),
  prop('points', 'Points', 'number', [], 'f'),
  prop('review', 'Review', 'date', [], 'g'),
];
const today = '2026-09-30'; // a Wednesday
const ctx: QuickEntryContext = { properties, today };
const parse = (text: string, literal?: QuickEntryContext['literal']) => parseQuickEntry(text, { ...ctx, ...(literal ? { literal } : {}) });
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
  it('[CMD-36] nothing left for the title gives an empty title', () => {
    expect(parse('#calls tomorrow').title).toBe('');
    expect(parse('Someday').title).toBe('');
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
    const p1 = 'o-priority-P1';
    expect(parse('Fix the gutter /priority p1 soon').values.props).toEqual({ priority: p1 });
    expect(parse('Fix the gutter /priority p1 soon').title).toBe('Fix the gutter soon');
    expect(parse('Ask /Waiting On Ravi about it').values.props).toEqual({ waiting_on: 'Ravi' });
    expect(parse('Ask /waiting_on Ravi about it').values.props).toEqual({ waiting_on: 'Ravi' });
    expect(parse('Plan /do fri the trip').values.do_date).toBe('2026-10-02');
    expect(parse('Plan /deadline next fri the trip').values.deadline).toBe('2026-10-09');
    expect(parse('Plan /tag travel trip').values.tags).toEqual(['travel']);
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
  it('[CMD-38] a date phrase at the end is the do date; earlier it is title text', () => {
    expect(parse('Call mum tomorrow').values.do_date).toBe('2026-10-01');
    expect(parse('Tomorrow call mum')).toMatchObject({ title: 'Tomorrow call mum', values: { tags: [], props: {} } });
    expect(parse('Pay May rent').title).toBe('Pay May rent');
    expect(parse('Plan trip next fri').values.do_date).toBe('2026-10-09');
    expect(parse('Plan trip day after tomorrow').values.do_date).toBe('2026-10-02');
  });
  it('[CMD-38] due, deadline, tag, inbox, someday and property names at the end', () => {
    const r = parse('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.');
    expect(r.title).toBe('Fix the gutter');
    expect(r.values).toEqual({ tags: ['home'], deadline: '2026-10-15', props: { priority: 'o-priority-P1', estimate: 60 } });
    expect(tinted('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.')).toEqual(['estimate 1 hour', 'priority P1', 'tag home', 'deadline October 15']);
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
    expect(parse('Ring Ravi PRIORITY p2,').values.props).toEqual({ priority: 'o-priority-P2' });
  });
  it('[CMD-38] a time after a date stays in the title; a time alone sets nothing', () => {
    expect(parse('Call mum tomorrow 5pm')).toMatchObject({ title: 'Call mum 5pm', values: { do_date: '2026-10-01' } });
    expect(parse('Call mum fri at 9:30')).toMatchObject({ title: 'Call mum at 9:30', values: { do_date: '2026-10-02' } });
    expect(parse('Call mum due fri 5 pm')).toMatchObject({ title: 'Call mum 5 pm', values: { due_date: '2026-10-02' } });
    expect(parse('Call at 5pm')).toMatchObject({ title: 'Call at 5pm', values: { tags: [], props: {} } });
    expect(parse('Standup tomorrow 5pm #work').values.do_date).toBe('2026-10-01');
  });
});

describe('quick entry: values', () => {
  it('[CMD-39] options by label, several words too', () => {
    expect(parse('Borrow a ladder context next door').values.props).toEqual({ context: ['o-context-Next door'] });
    expect(parse('Borrow a ladder /context Next Door please').values.props).toEqual({ context: ['o-context-Next door'] });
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
  it('[CMD-39] durations', () => {
    expect(parseDuration('15m')).toBe(15);
    expect(parseDuration('1h30m')).toBe(90);
    expect(parseDuration('2 hours')).toBe(120);
    expect(parseDuration('30 minutes')).toBe(30);
    expect(parseDuration('soon')).toBeUndefined();
  });
  it('[PROP-20] one duration reader for every place: the forms the panes and pickers used to take, and words', () => {
    for (const [text, minutes] of [['15m', 15], ['90', 90], ['1h', 60], ['1h 30m', 90], ['1h30', 90], ['1 hour', 60], ['1 hour 30 minutes', 90], [' 45 MIN ', 45]] as const) {
      expect(parseDuration(text), text).toBe(minutes);
    }
    for (const text of ['', 'soon', '1.5h', '-5m', 'h']) expect(parseDuration(text), text).toBeUndefined();
  });
});

describe('quick entry: twice, kept as text', () => {
  it('[CMD-40] the rightmost counts; the other stays title text', () => {
    expect(parse('Call mum tomorrow /do fri')).toMatchObject({ title: 'Call mum tomorrow', values: { do_date: '2026-10-02' } });
    expect(parse('Call /do fri mum tomorrow')).toMatchObject({ title: 'Call /do fri mum', values: { do_date: '2026-10-01' } });
    expect(parse('Fix /priority P1 priority P2').values.props).toEqual({ priority: 'o-priority-P2' });
    expect(parse('Fix /priority P1 priority P2').title).toBe('Fix /priority P1');
  });
  it('[CMD-40] tags and multi-select options add up', () => {
    expect(parse('Pack #trip #home tag bags').values.tags).toEqual(['trip', 'home', 'bags']);
    expect(parse('Charge /context laptop context phone').values.props).toEqual({ context: ['o-context-Laptop', 'o-context-Phone'] });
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
    expect(names.slice(0, 6)).toEqual(['Do date', 'Due date', 'Deadline', 'Tags', 'Inbox', 'Someday']);
    expect(names.slice(6)).toEqual(['Priority', 'Estimate', 'Context', 'Waiting on', 'Urgent', 'Points', 'Review']);
  });
});
