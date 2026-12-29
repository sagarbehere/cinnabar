import { parseQuickEntry, previewRowEdit, DEFAULT_WORKDAYS, type EntryGroupValue } from '@cinnabar/core';
import { propertyDef as prop } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { addDays, asPropKey } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import {
  clearOf,
  completionAt,
  entryTaskOf,
  followKept,
  keptZones,
  ownTints,
  quickSummary,
  repeatRefused,
  type RowOwn,
  rowEditOf,
  summaryLead,
  tintPieces,
  rowEditTitle,
} from './quick-entry';

const properties = [
  prop('priority', 'Priority', 'select', ['P1', 'P2'], 'a'),
  prop('estimate', 'Estimate', 'duration', [], 'b'),
  prop('context', 'Context', 'multi_select', ['Laptop', 'Phone'], 'c'),
  prop('urgent', 'Urgent', 'boolean', [], 'd'),
];
const today = '2026-09-30'; // a Wednesday

describe("the summary line's start", () => {
  it('[UI-68] [CMD-36] [CMD-44] "Creates" a task, "Saves" an edit, and "Needs a title" with none left', () => {
    expect(summaryLead(false)).toEqual({ verb: 'Creates', noTitle: 'Needs a title' });
    expect(summaryLead(true)).toEqual({ verb: 'Saves', noTitle: 'Needs a title' });
  });
});

describe('the row editor’s tints', () => {
  // As core's ownValues reads a task: an own "off" Someday never makes a tint.
  const own = {
    tags: ['calls', 'home'],
    do_date: '2026-10-02',
    deadline: '2026-10-06',
    someday: true,
    inbox: true,
    props: { priority: 'o-p1', context: ['o-laptop'], urgent: false },
  };

  it('[UI-70] the task’s own fields in order, as quick entry writes them; not Inbox, not inherited values', () => {
    expect(ownTints(own, properties, { today, format: '24h' }).map((t) => t.label)).toEqual([
      '#calls',
      '#home',
      'Fri 2 Oct',
      'deadline Tue 6 Oct',
      'someday',
      'priority P1',
      'context Laptop',
      'urgent no',
    ]);
    expect(
      ownTints({ ...own, someday: false }, properties, { today, format: '24h' }).map((t) => t.label),
    ).not.toContain('someday');
  });

  it('[UI-70] [CMD-60] [CMD-44] the task’s repeat is the last tint, as quick entry reads it; removed, the edit clears it', () => {
    const repeating = { ...own, repeat: { phrase: 'every Mon', time: null } };
    const tints = ownTints(repeating, properties, { today, format: '24h' });
    expect(tints.at(-1)).toMatchObject({ id: 'repeats', field: 'repeats', label: 'every Mon', name: 'Repeats' });
    expect(clearOf(tints, tints.slice(0, -1))).toEqual({ tags: [], fields: ['repeats'] });
  });

  it('[UI-70] [UI-98] an own date’s time follows it in the time format, as the row editor writes it back', () => {
    const timed = { ...own, do_time: '09:30', deadline_time: '17:00' };
    expect(ownTints(timed, properties, { today, format: '24h' }).map((t) => t.label)).toEqual(
      expect.arrayContaining(['Fri 2 Oct 09:30', 'deadline Tue 6 Oct 17:00']),
    );
    expect(ownTints(timed, properties, { today, format: '12h' }).map((t) => t.label)).toEqual(
      expect.arrayContaining(['Fri 2 Oct 9:30 am', 'deadline Tue 6 Oct 5:00 pm']),
    );
    // D110: a fixed time set in another zone is that zone's, and says so
    expect(
      ownTints(timed, properties, { today, format: '24h', zones: { deadline: 'Asia/Kolkata' } }).map((t) => t.label),
    ).toContain('deadline Tue 6 Oct 17:00 in Kolkata');
  });

  it('[CMD-44] removed tints are the edit’s clear list: tags by value, other fields by key', () => {
    const tints = ownTints(own, properties, { today, format: '24h' });
    expect(clearOf(tints, tints)).toBeUndefined();
    expect(
      clearOf(
        tints,
        tints.filter((t) => !['tag:calls', 'deadline', 'context'].includes(t.id)),
      ),
    ).toEqual({ tags: ['calls'], fields: ['deadline', 'context'] });
  });
});

describe('completion', () => {
  it('[CMD-43] the list shows core’s items, at most 12, with a field’s kind and a date as hints', () => {
    const at = (text: string, tags: string[] = []) =>
      completionAt(text, text.length, properties, tags, { today, weekStart: 1, workdays: DEFAULT_WORKDAYS })?.items;
    expect(at('Plan /pri')?.map((i) => `${i.label}|${i.hint}|${i.group}`)).toEqual(['Priority|select|Your properties']);
    expect(
      at('Plan /Do date ')
        ?.slice(0, 3)
        .map((i) => `${i.label}|${i.hint}`),
    ).toEqual(['Today|Wed 30 Sep', 'Tomorrow|Thu 1 Oct', 'Fri|Fri 2 Oct']);
    expect(
      at(
        'Plan #',
        Array.from({ length: 20 }, (_, i) => `t${String(i).padStart(2, '0')}`),
      ),
    ).toHaveLength(12);
    expect(at('Plan #t', ['t'])?.map((i) => i.hint)).toEqual([undefined]);
  });
});

describe('the tinted text', () => {
  const text = 'Call mum #calls tomorrow';
  const spans = [
    { start: 9, end: 15 },
    { start: 16, end: 24 },
  ];

  it('[UI-68] [UI-71] cuts the text into plain and tinted pieces that join back into it', () => {
    const pieces = tintPieces(text, spans);
    expect(pieces.map((p) => [p.text, p.tint])).toEqual([
      ['Call mum ', false],
      ['#calls', true],
      [' ', false],
      ['tomorrow', true],
    ]);
    expect(pieces.map((p) => p.text).join('')).toBe(text);
    expect(pieces.every((p) => p.anchor === undefined)).toBe(true);
  });

  it('[CMD-43] a completion list hangs inside a plain piece, or after the text', () => {
    expect(tintPieces('Call mum ', [], 5)).toEqual([{ text: 'Call mum ', tint: false, start: 0, anchor: 5 }]);
    expect(tintPieces(text, spans, 24).at(-1)).toEqual({ text: '', tint: false, start: 24, anchor: 0 });
    expect(tintPieces(text, spans, 10).some((p) => p.anchor !== undefined)).toBe(false);
  });
});

describe('what Enter saves from the row editor (R-70, ADR 126)', () => {
  const parsed = (title: string, typed = false) => ({
    title,
    values: { tags: [], do_date: '2026-10-05', props: {} },
    typed,
  });
  it('[CMD-44] the title only when it changed: a date typed after an unchanged title sends no title', () => {
    expect(
      rowEditOf({ saved: 'Plan trip', draft: 'Plan trip tmrw', parsed: parsed('Plan trip', true), clear: undefined }),
    ).toEqual({ values: parsed('', true).values });
    expect(
      rowEditOf({ saved: 'Plan trip', draft: 'Plan the trip', parsed: parsed('Plan the trip'), clear: undefined }),
    ).toEqual({ title: 'Plan the trip' });
    expect(
      rowEditOf({ saved: 'Plan trip', draft: 'Plan trip', parsed: parsed('Plan trip'), clear: undefined }),
    ).toBeNull();
    expect(rowEditOf({ saved: 'Plan trip', draft: '  ', parsed: parsed(''), clear: undefined })).toBe('no title');
  });
});

describe("parts kept as text, and the entry row's task (R-70)", () => {
  const tmrw = { start: 10, end: 14, text: 'tmrw' };
  it('[CMD-41] a kept part moves with an edit before it, stays with one after it, and goes when its words change', () => {
    expect(followKept([tmrw], 'Plan trip tmrw', 'Plan a trip tmrw')).toEqual([{ start: 12, end: 16, text: 'tmrw' }]);
    expect(followKept([tmrw], 'Plan trip tmrw', 'Plan trip tmrw!')).toEqual([]); // a character joined to its word
    expect(followKept([tmrw], 'Plan trip tmrw', 'Plan trip tmrw again')).toEqual([tmrw]);
    expect(followKept([tmrw], 'Plan trip tmrw', 'Plan trip tomorrow')).toEqual([]);
  });

  it('[CMD-44] text kept as text that changes the title is a save, so the summary says "changed" exactly when Enter saves', () => {
    const kept = rowEditOf({
      saved: 'Plan trip',
      draft: 'Plan trip tmrw',
      parsed: { title: 'Plan trip tmrw', values: { tags: [], props: {} }, typed: false },
      clear: undefined,
    });
    expect(kept).toEqual({ title: 'Plan trip tmrw' });
  });

  it('[CMD-27] [CMD-36] the entry row makes a task only from text that leaves a title', () => {
    const task = (text: string) =>
      entryTaskOf(parseQuickEntry(text, { properties, today: FIXTURE_TODAY, weekStart: 1 }), text);
    expect(task('Call mum #calls')).toMatchObject({ title: 'Call mum', values: { tags: ['calls'] } });
    expect(task('#calls')).toBeNull(); // nothing left for a title ([CMD-36])
    expect(task('   ')).toBeNull();
    expect(entryTaskOf(undefined, 'Call mum')).toBeNull();
  });
});

describe('the title a row edit keeps (R-159)', () => {
  it('[CMD-44] is the saved title while its words are unchanged, else the typed one, for the save and the summary alike', () => {
    expect(rowEditTitle({ saved: 'Buy milk #home', draft: 'Buy milk #home', parsed: { title: 'Buy milk' } })).toBe(
      'Buy milk #home',
    );
    expect(rowEditTitle({ saved: 'Buy milk', draft: 'Buy oat milk #home', parsed: { title: 'Buy oat milk' } })).toBe(
      'Buy oat milk',
    );
  });
});

describe('a repeat in the summary (ADR 204 decision 19)', () => {
  const q = parseQuickEntry('Water plants sat every mon #home', { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
  const parts = (repeat: Parameters<typeof quickSummary>[2]['repeat']) =>
    quickSummary(q, [], { today: FIXTURE_TODAY, timeFormat: '24h', repeat }, [])?.parts.map((p) =>
      [p.label ?? '', p.value, p.kind].join('|'),
    );

  it('[UI-68] [CMD-60] the dates as the repeat moves them, then the repeat, then tags; until core answers, the dates and the repeat as typed', () => {
    const moved = {
      ok: true as const,
      value: { phrase: 'every Mon', dates: { do_date: { date: '2026-10-05', time: '17:00' } } },
    };
    expect(parts(moved)).toEqual(['Do|Mon 5 Oct 17:00|field', '|Repeats every Mon|field', '|#home|tag']);
    expect(parts(undefined)).toEqual(['Do|Sat 3 Oct|field', '|Repeats every mon|field', '|#home|tag']);
    expect(repeatRefused(q, moved)).toBe(false);
  });

  it('[UI-70] [CMD-60] a row edit lists the repeat the task keeps, as it is shown; a removed one isn’t listed', () => {
    const own = { tags: [], props: {}, do_date: '2026-10-05', repeat: { phrase: 'every Mon', time: null } };
    const edited = parseQuickEntry('tue', { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
    const saved = (clear?: { fields: string[] }) => {
      const values = previewRowEdit(
        { own, inherited: {} },
        { values: edited.values, ...(clear ? { clear } : {}) },
        [],
      ).values;
      return quickSummary(
        { ...edited, title: 'Water plants', values },
        [],
        { today: FIXTURE_TODAY, timeFormat: '24h', repeat: null },
        [],
        true,
      )?.parts.map((p) => p.value);
    };
    expect(saved()).toEqual(['Tue 29 Sep', 'Repeats every Mon']);
    expect(saved({ fields: ['repeats'] })).toEqual(['Tue 29 Sep']);
  });

  it('[UI-70] [DATA-63] a kept Someday the typed repeat’s do date turns off isn’t listed, as saving turns it off', () => {
    const own = { tags: [], props: {}, someday: true };
    const edited = parseQuickEntry('every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
    const values = previewRowEdit({ own, inherited: {} }, { values: edited.values }, []).values;
    const shown = (off?: readonly ('inbox' | 'someday')[]) => {
      const repeat = {
        ok: true as const,
        value: { phrase: 'every Mon', dates: { do_date: { date: '2026-09-28', time: null } }, ...(off ? { off } : {}) },
      };
      return quickSummary(
        { ...edited, title: 'Water plants', values },
        [],
        { today: FIXTURE_TODAY, timeFormat: '24h', repeat },
        [],
        true,
      )?.parts.map((p) => p.value);
    };
    expect(shown()).toEqual(['Mon 28 Sep', 'Repeats every Mon', 'Someday']);
    expect(shown(['someday'])).toEqual(['Mon 28 Sep', 'Repeats every Mon']);
  });

  it('[UI-68] [CMD-60] a refusal: its words in the repeat’s place, muted, and Enter refuses', () => {
    const refused = { ok: false as const, problem: '“every Mon until 1 Sep 2026” ends before its first date.' };
    expect(parts(refused)).toEqual([
      'Do|Sat 3 Oct|field',
      '|“every Mon until 1 Sep 2026” ends before its first date.|problem',
      '|#home|tag',
    ]);
    expect(repeatRefused(q, refused)).toBe(true);
    expect(
      repeatRefused(parseQuickEntry('Water plants', { properties: [], today: FIXTURE_TODAY, weekStart: 1 }), refused),
    ).toBe(false); // an answer to text gone
  });
});

describe('a time in the summary (ADR 200)', () => {
  it('[CMD-38] [UI-98] a date’s time shows after it, in the time format', () => {
    const q = parseQuickEntry('Call the bank tomorrow 5pm', { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
    const parts = (timeFormat: '24h' | '12h') =>
      quickSummary(q, [], { today: FIXTURE_TODAY, timeFormat }, [])?.parts.map((p) => p.value);
    expect(parts('24h')).toEqual(['Mon 28 Sep 17:00']);
    expect(parts('12h')).toEqual(['Mon 28 Sep 5:00 pm']);
  });

  it('[CMD-39] [PROP-27] a date property’s value shows as its chip does: its date, then its time in the time format', () => {
    const review = [prop('review', 'Review', 'date')];
    const parts = (text: string, timeFormat: '24h' | '12h' = '24h') =>
      quickSummary(
        parseQuickEntry(text, { properties: review, today: FIXTURE_TODAY, weekStart: 1 }),
        review,
        { today: FIXTURE_TODAY, timeFormat },
        [],
      )?.parts.map((p) => [p.label, p.value]);
    expect(parts('Check roof review fri 5pm')).toEqual([['Review', '2026-10-02 17:00']]);
    expect(parts('Check roof review fri 5pm', '12h')).toEqual([['Review', '2026-10-02 5:00 pm']]);
    expect(parts('Check roof review fri')).toEqual([['Review', '2026-10-02']]);
  });
});

describe('the row editor’s line for a time set elsewhere (R-391)', () => {
  it('[UI-98] [CMD-44] D110: the line names the zone where the save keeps the own time, and not where a time is typed', () => {
    const own: RowOwn = {
      values: { tags: [], props: {}, deadline: '2026-10-02', deadline_time: '02:00' },
      inherited: {},
      tints: [],
      zones: { deadline: 'Asia/Kolkata' },
      noRepeat: false,
      id: 't1',
      parent: { inbox: false, someday: false },
    };
    const line = (text: string) => {
      const q = parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
      const { values, ownTimes } = previewRowEdit({ own: own.values, inherited: {} }, { values: q.values }, []);
      return quickSummary(
        { ...q, values },
        [],
        { today: FIXTURE_TODAY, timeFormat: '24h', zones: keptZones(own, ownTimes) },
        [],
        true,
      )?.parts.map((p) => p.value);
    };
    expect(line('Renamed')).toEqual(['Fri 2 Oct 02:00 in Kolkata']); // untouched: kept as set
    expect(line('Renamed deadline mon')).toEqual(['Mon 28 Sep 02:00 in Kolkata']); // a date alone keeps the time and its zone (Q-N)
    expect(line('Renamed deadline mon 9:00')).toEqual(['Mon 28 Sep 09:00']); // typed: this device's
  });
});

describe('the entry row’s group in the summary (ADR 212’s amendment, point 7)', () => {
  const group: EntryGroupValue = { kind: 'property', key: asPropKey('priority'), option: 'o-p2' };
  const summary = (text: string, g: EntryGroupValue | null = group) =>
    quickSummary(
      parseQuickEntry(text, { properties, today, weekStart: 1 }),
      properties,
      { today, timeFormat: '24h', group: g ?? undefined },
      [],
    );

  it('[CMD-29] [UI-68] before anything is typed the line says the group’s value alone; with a title, after it; none with no group', () => {
    expect(summary('')).toEqual({ title: null, parts: [{ label: 'Priority', value: 'P2', kind: 'field' }] });
    expect(summary('Buy milk')).toEqual({
      title: 'Buy milk',
      parts: [{ label: 'Priority', value: 'P2', kind: 'field' }],
    });
    expect(summary('Buy milk #home')?.parts.map((p) => p.value)).toEqual(['#home', 'P2']);
    expect(summary('Buy milk', null)).toBeNull();
  });

  it('[CMD-29] a value of the property typed shows (core’s plan then gives no option: review F2 of 157cb34); a part with no title left still needs one', () => {
    expect(summary('Buy milk priority P1', null)?.parts.map((p) => p.value)).toEqual(['P1']);
    expect(summary('Buy milk priority P1')?.parts.map((p) => p.value)).toEqual(['P1']); // the group's answer from before it was typed
    expect(summary('#home')).toEqual({
      title: '',
      parts: [
        { value: '#home', kind: 'tag' },
        { label: 'Priority', value: 'P2', kind: 'field' },
      ],
    });
  });
  it('[CMD-29] [UI-68] ADR 266 decision 7: a date group’s day shows as a typed do date would; a do date typed wins', () => {
    const tomorrow: EntryGroupValue = { kind: 'date', field: 'do_date', day: addDays(today, 1) };
    expect(summary('Call Bob', tomorrow)?.parts.map((p) => p.label)).toEqual(['Do']);
    expect(summary('Call Bob', tomorrow)?.parts[0]?.value).toBe('Thu 1 Oct');
    const typedDay = summary('Call Bob do mon', tomorrow)?.parts[0]?.value;
    expect(typedDay).toBe(summary('Call Bob do mon', null)?.parts[0]?.value);
  });
});
