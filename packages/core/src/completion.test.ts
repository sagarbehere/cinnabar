import { addDays } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { completionItems, type CompletionContext } from './completion';
import { parseQuickEntry } from './quick-entry';
import { rankTags } from './tags';
import { fixtureDefs } from './testing';

const properties = fixtureDefs();
const tags = ['calls', 'home', 'homework', 'work'];
const today = '2026-09-30'; // a Wednesday
const ctx: CompletionContext = { properties, tags, dates: { today, weekStart: 1 } };
const at = (text: string, c = ctx) => completionItems(text, text.length, c)?.items.map((i) => `${i.label}|${i.insert}`);

describe('completionItems', () => {
  it('[CMD-43] after `/`: the fields by name or alias, built-ins first, then properties under one heading', () => {
    const items = completionItems('Plan /', 6, ctx)?.items ?? [];
    expect(items.map((i) => i.id)).toEqual([
      'field:do_date', 'field:due_date', 'field:deadline', 'field:tags', 'field:inbox', 'field:someday',
      ...properties.map((p) => `field:${p.key}`),
    ]);
    expect(items.filter((i) => i.group).map((i) => `${i.id} ${i.group}`)).toEqual([`field:${properties[0]?.key} Your properties`]);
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
      'Today|today ', 'Tomorrow|tomorrow ', 'Fri|fri ', 'Sat|sat ', 'Sun|sun ', 'Mon|mon ', 'Tue|tue ', 'Next week|next week ',
    ]);
    expect(at('Plan /due t')).toEqual(['Today|today ', 'Tomorrow|tomorrow ', 'Sat|sat ', 'Tue|tue ', 'Next week|next week ']);
    expect(at('Plan /due 12 dec')).toBeUndefined(); // any other date is just typed
    expect(at('Plan /Do date ', { properties, tags })).toBeUndefined();
  });

  it('[CMD-43] every date offered reads back as its date, whatever today and the week start (ADR 072)', () => {
    for (let d = 0; d < 7; d++) {
      const day = addDays('2026-09-28', d); // Mon 28 Sep … Sun 4 Oct
      for (let weekStart = 1; weekStart <= 7; weekStart++) {
        for (const item of completionItems('Plan /Do date ', 14, { properties, tags, dates: { today: day, weekStart } })?.items ?? []) {
          if (item.kind !== 'date') throw new Error(`not a date: ${item.id}`);
          const read = parseQuickEntry(`Plan /Do date ${item.insert}`, { properties, today: day, weekStart }).values.do_date;
          expect(read, `${day}, week start ${weekStart}, ${item.label}`).toBe(item.date);
        }
      }
    }
  });
});
