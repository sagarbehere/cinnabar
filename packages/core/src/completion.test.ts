import { addDays, asPropId, asPropKey } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORKDAYS } from './repeat-rule';
import { completionItems, type CompletionContext, valueBoxCompletion } from './completion';
import { parseQuickEntry } from './quick-entry';
import { rankTags } from './tags';
import { fixtureDefs } from './testing';

const properties = fixtureDefs();
const tags = ['calls', 'home', 'homework', 'work'];
const today = '2026-09-30'; // a Wednesday
const ctx: CompletionContext = { properties, tags, dates: { today, weekStart: 1, workdays: DEFAULT_WORKDAYS } };
const at = (text: string, c = ctx) => completionItems(text, text.length, c)?.items.map((i) => `${i.label}|${i.insert}`);

describe('completionItems', () => {
  it('[CMD-43] after `/`: the fields by name or alias, built-ins first, then properties under one heading', () => {
    const items = completionItems('Plan /', 6, ctx)?.items ?? [];
    expect(items.map((i) => i.id)).toEqual([
      'field:do_date',
      'field:due_date',
      'field:deadline',
      'field:tags',
      'field:inbox',
      'field:someday',
      'field:repeats',
      ...properties.map((p) => `field:${p.key}`),
    ]);
    expect(items.filter((i) => i.group).map((i) => `${i.id} ${i.group}`)).toEqual([
      `field:${properties[0]?.key} Your properties`,
    ]);
    expect(at('Plan /pri')).toEqual(['Priority|/Priority ']);
    expect(at('Plan /tag')).toEqual(['Tags|/Tags ']); // an alias
  });

  it('[CMD-34] [CMD-43] after `#`: existing tags spelt so, then starting with it, then the rest; then Create', () => {
    expect(at('Plan #')).toEqual(['#calls|#calls ', '#home|#home ', '#homework|#homework ', '#work|#work ']);
    expect(at('Plan #work')).toEqual(['#work|#work ', '#homework|#homework ']); // spelt so: no Create
    expect(at('Plan #wor')).toEqual(['#work|#work ', '#homework|#homework ', 'Create #wor|#wor ']);
    expect(at('Plan #a&b')).toBeUndefined(); // can't be a tag
    expect(rankTags('home', tags)).toEqual(['home', 'homework']);
  });

  it('[CMD-43] after `/field `: tags without #, or a select’s options, narrowed by what’s typed', () => {
    expect(at('Plan /tag ho')).toEqual(['#home|home ', '#homework|homework ', 'Create #ho|ho ']);
    expect(at('Plan /priority p')).toEqual(['P1|P1 ', 'P2|P2 ', 'P3|P3 ', 'P4|P4 ']);
    expect(at('Plan /energy hi')).toEqual(['high|high ']);
    expect(at('Plan /estimate ')).toBeUndefined(); // no list for a duration
    expect(at('Plan more')).toBeUndefined();
    expect(completionItems('Plan #ho tomorrow', 5, ctx)).toBeNull(); // only at the end of a word
  });

  it('[CMD-43] after a date field: Today, Tomorrow, the next five days, Next week, narrowed; none without dates', () => {
    expect(at('Plan /Do date ')).toEqual([
      'Today|today ',
      'Tomorrow|tomorrow ',
      'Fri|fri ',
      'Sat|sat ',
      'Sun|sun ',
      'Mon|mon ',
      'Tue|tue ',
      'Next week|next week ',
    ]);
    expect(at('Plan /due t')).toEqual([
      'Today|today ',
      'Tomorrow|tomorrow ',
      'Sat|sat ',
      'Tue|tue ',
      'Next week|next week ',
    ]);
    expect(at('Plan /due 12 dec')).toBeUndefined(); // any other date is just typed
    expect(at('Plan /Do date ', { properties, tags })).toBeUndefined();
  });

  it('[CMD-43] every date offered reads back as its date, whatever today and the week start (ADR 072)', () => {
    for (let d = 0; d < 7; d++) {
      const day = addDays('2026-09-28', d); // Mon 28 Sep … Sun 4 Oct
      for (let weekStart = 1; weekStart <= 7; weekStart++) {
        for (const item of completionItems('Plan /Do date ', 14, {
          properties,
          tags,
          dates: { today: day, weekStart, workdays: DEFAULT_WORKDAYS },
        })?.items ?? []) {
          if (item.kind !== 'date') throw new Error(`not a date: ${item.id}`);
          const read = parseQuickEntry(`Plan /Do date ${item.insert}`, { properties, today: day, weekStart }).values
            .do_date;
          expect(read, `${day}, week start ${weekStart}, ${item.label}`).toBe(item.date);
        }
      }
    }
  });
});

describe('valueBoxCompletion', () => {
  const box = { schema: { properties }, tags };
  const offer = (field: string, list: boolean, text: string, caret = text.length) => {
    const c = valueBoxCompletion({ field, list }, text, caret, box);
    return c && { start: c.start, end: c.end, items: c.items.map((i) => `${i.label}|${i.insert}`) };
  };
  const take = (field: string, list: boolean, text: string, pick = 0) => {
    const c = valueBoxCompletion({ field, list }, text, text.length, box);
    const item = c?.items[pick];
    return c && item ? text.slice(0, c.start) + item.insert + text.slice(c.end) : null;
  };

  it('[UI-97] tags: existing ones the item matches, ranked as the tag picker ranks them, never Create', () => {
    expect(offer('tags', true, 'wor')).toEqual({ start: 0, end: 3, items: ['#work|work', '#homework|homework'] });
    expect(offer('tags', true, '#ho')?.items).toEqual(['#home|home', '#homework|homework']); // a leading # ignored
    expect(offer('tags', true, 'newtag')).toBeNull(); // a new tag: nothing offered, the typed text stands
    expect(offer('tags', true, 'a&b')).toBeNull(); // can't be a tag
    expect(offer('tags', false, 'cal')?.items).toEqual(['#calls|calls']); // "contains": one value
  });

  it('[UI-97] a list: the item after the last comma before the cursor, at its end; items already in the box not offered', () => {
    expect(offer('tags', true, 'work, ho')).toEqual({ start: 6, end: 8, items: ['#home|home', '#homework|homework'] });
    expect(offer('tags', true, 'home, ho')?.items).toEqual(['#homework|homework']);
    expect(take('tags', true, 'calls, wo')).toBe('calls, work');
    expect(offer('tags', true, 'wo, calls', 2)).toEqual({
      start: 0,
      end: 2,
      items: ['#work|work', '#homework|homework'],
    }); // the cursor at an item's end
    expect(offer('tags', true, 'work, calls', 2)).toBeNull(); // the cursor inside an item
    expect(offer('tags', true, 'work, ')).toBeNull(); // an empty item
    expect(offer('tags', true, '"a, b", ho')?.start).toBe(8); // a comma inside quotes doesn't start an item
    expect(offer('tags', true, '"ho')).toBeNull(); // an item that starts with a quote
    expect(offer('tags', true, '#home, ho')?.items).toEqual(['#homework|homework']); // R-367: `#home` is home, in the box already
    expect(offer('tags', true, 'ho, Home', 2)?.items).toEqual(['#homework|homework']); // after the cursor too, in any case
    for (const after of [', ', ',', ', work,', ', , work']) {
      // review F1 of e86daae: an unfinished rest doesn't stop the list
      expect(offer('tags', true, `ho${after}`, 2)?.items, after).toEqual(['#home|home', '#homework|homework']);
    }
  });

  it('[UI-97] options: those whose label holds the text, in their order, written as the box writes them', () => {
    expect(offer('priority', true, 'p')?.items).toEqual(['P1|P1', 'P2|P2', 'P3|P3', 'P4|P4']);
    expect(offer('energy', false, 'HI')?.items).toEqual(['high|high']); // any case
    expect(take('priority', true, 'P1, p', 1)).toBe('P1, P3'); // P1 is in the box already
    expect(offer('priority', true, 'x')).toBeNull();
  });

  it('[UI-97] a rule’s box writes an option by its label, and leaves out one whose label an earlier option has', () => {
    const level = {
      id: asPropId('p-level'),
      key: asPropKey('level'),
      name: 'Level',
      type: 'select' as const,
      options: [
        { id: 'a', label: 'Low' },
        { id: 'b', label: 'Low' },
        { id: 'c', label: 'Low, really' },
      ],
    };
    const lists = { schema: { properties: [level] }, tags };
    const items = (box: { field: string; list: boolean; rule?: boolean }) =>
      valueBoxCompletion(box, 'lo', 2, lists)?.items.map((i) => `${i.id}|${i.insert}`);
    expect(items({ field: 'level', list: false, rule: true })).toEqual(['option:a|Low', 'option:c|Low, really']); // b can't be named in a rule
    expect(items({ field: 'level', list: true })).toEqual([
      'option:a|id:"a"',
      'option:b|id:"b"',
      'option:c|"Low, really"',
    ]); // filter text names each
    const inBox = (text: string) =>
      valueBoxCompletion({ field: 'level', list: true }, text, text.length, lists)?.items.map((i) => i.id) ?? null;
    expect(inBox('"Low, really", lo')).toEqual(['option:a', 'option:b']); // R-367: a quoted item with a comma is one item, in the box already
    expect(inBox('id:"a", lo')).toEqual(['option:b', 'option:c']); // an option named by its id
    expect(
      valueBoxCompletion({ field: 'tags', list: false, rule: true }, 'wor', 3, lists)?.items.map((i) => i.insert),
    ).toEqual(['work', 'homework']);
  });

  it('[UI-97] other fields offer nothing', () => {
    expect(offer('estimate', false, '1h')).toBeNull();
    expect(offer('title', false, 'wor')).toBeNull();
    expect(offer('do_date', false, 'tod')).toBeNull();
    expect(offer('no_such_field', false, 'wor')).toBeNull();
  });
});
