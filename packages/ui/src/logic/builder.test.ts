import { FIXTURE_FILTER_PROPERTIES, schema } from '@cinnabar/filter/testing';
import { parseFilter, type SchemaContext } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { fromBuilder, opLabel, toBuilder, valuePlaceholder, type BuilderCondition } from './builder';

const ctx: SchemaContext = { ...schema, properties: FIXTURE_FILTER_PROPERTIES }; // R-338: the fixture's, as the app makes them
const parse = (text: string) => {
  const r = parseFilter(text, ctx);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

describe('view editor builder', () => {
  it('[UI-20] the Builder and Text tabs edit the same filter', () => {
    for (const text of [
      'do in this_week & open & (#work | #vps | priority >= P2)',
      'open & do <= today',
      'deadline within next 7d',
      'estimate < 1h & waiting_on contains "the bank"',
      'tags has_any [work, "deep work"] | no do',
      'under:"Todo app" & !done',
      'sql:"estimate < 60"',
      '',
    ]) {
      const filter = parse(text);
      const back = fromBuilder(toBuilder(filter, ctx), ctx);
      expect(back.ok && back.filter, text).toEqual(filter);
    }
  });

  it('shows the mock’s rows: conditions, a nested group, and custom rows it can’t edit', () => {
    const model = toBuilder(parse('do in this_week & open & (#work | #vps | priority >= P2) & !done'), ctx);
    expect(model.mode).toBe('all');
    expect(model.items).toEqual([
      { kind: 'condition', field: 'do_date', op: 'within', value: 'this week' }, // [FILT-26] written with a space
      { kind: 'condition', field: 'status', op: 'eq', value: 'open' },
      {
        kind: 'group',
        mode: 'any',
        items: [
          { kind: 'condition', field: 'tags', op: 'contains', value: 'work' },
          { kind: 'condition', field: 'tags', op: 'contains', value: 'vps' },
          { kind: 'condition', field: 'priority', op: 'gte', value: 'P2' },
        ],
      },
      { kind: 'custom', text: '!done', node: { not: { field: 'status', op: 'eq', value: 'done' } } },
    ]);
    expect(opLabel('date', 'within')).toBe('is within');
    expect(opLabel('select', 'gte')).toBe('is at least');
    expect(opLabel('tags', 'has_any')).toBe('has any of');
  });

  it('[UI-20] R-529: the do time reads as a time, before and after; its box shows a time', () => {
    expect((['eq', 'lt', 'lte', 'gt', 'gte'] as const).map((op) => opLabel('time', op))).toEqual([
      'is at',
      'is before',
      'is at or before',
      'is after',
      'is at or after',
    ]);
    expect(valuePlaceholder('time')).toBe('09:00');
    expect(opLabel('number', 'lt')).toBe('is less than');
  });

  it('[UI-20] reads typed values through filter (ADR 119): no quoting to type, a comma only between list items', () => {
    const read = (c: Omit<BuilderCondition, 'kind'>) =>
      fromBuilder({ mode: 'all', items: [{ kind: 'condition', ...c }] }, ctx);
    expect(read({ field: 'tags', op: 'has_any', value: '#work, deep work' })).toEqual({
      ok: true,
      filter: { field: 'tags', op: 'has_any', value: ['work', 'deep work'] },
    });
    expect(read({ field: 'do_date', op: 'within', value: 'next 7d' })).toEqual({
      ok: true,
      filter: { field: 'do_date', op: 'within', value: { rel: { nextDays: 7 } } },
    });
    expect(read({ field: 'do_date', op: 'eq', value: 'today+3d' })).toEqual({
      ok: true,
      filter: { field: 'do_date', op: 'eq', value: { rel: { offsetDays: 3 } } },
    });
    expect(read({ field: 'do_date', op: 'is_empty', value: '' })).toEqual({
      ok: true,
      filter: { field: 'do_date', op: 'is_empty' },
    });
    expect(read({ field: 'estimate', op: 'lt', value: '1h 30m' })).toEqual({
      ok: true,
      filter: { field: 'estimate', op: 'lt', value: 90 },
    });
    expect(read({ field: 'priority', op: 'in', value: 'P1, P2' })).toEqual({
      ok: true,
      filter: { field: 'priority', op: 'in', value: ['o-p1', 'o-p2'] },
    });
    // R-57's bugs: a value with = or <, a backslash and a space, a comma inside one list item.
    expect(read({ field: 'waiting_on', op: 'eq', value: 'a=b' })).toEqual({
      ok: true,
      filter: { field: 'waiting_on', op: 'eq', value: 'a=b' },
    });
    expect(read({ field: 'waiting_on', op: 'contains', value: 'a<b' })).toEqual({
      ok: true,
      filter: { field: 'waiting_on', op: 'contains', value: 'a<b' },
    });
    expect(read({ field: 'waiting_on', op: 'eq', value: 'C:\\dir name' })).toEqual({
      ok: true,
      filter: { field: 'waiting_on', op: 'eq', value: 'C:\\dir name' },
    });
    expect(read({ field: 'tags', op: 'has_any', value: '"a, b", c' })).toEqual({
      ok: true,
      filter: { field: 'tags', op: 'has_any', value: ['a, b', 'c'] },
    });
    expect(read({ field: 'estimate', op: 'lt', value: 'soon' })).toEqual({
      ok: false,
      error: expect.stringMatching(/needs a duration/),
      path: [0],
    });
  });

  it('[UI-20] the Inbox, a bare yes/no condition, edits in the Builder and saves unchanged (R-57)', () => {
    const inbox = parse('inbox & open');
    const model = toBuilder(inbox, ctx);
    expect(model.items[0]).toEqual({ kind: 'condition', field: 'inbox', op: 'eq', value: 'yes' });
    expect(fromBuilder(model, ctx)).toEqual({ ok: true, filter: inbox });
  });

  it('[UI-20] a value is shown as written, never with its quotes (R-57)', () => {
    const shown = (text: string) => (toBuilder(parse(text), ctx).items[0] as BuilderCondition).value;
    expect(shown('waiting_on = "a=b"')).toBe('a=b');
    expect(shown('waiting_on = "C:\\\\dir name"')).toBe('C:\\dir name');
    expect(shown('tags has_any ["a, b", c]')).toBe('"a, b", c');
  });

  it('points at the row that doesn’t parse', () => {
    const model = toBuilder(parse('open & (priority >= P2 | #x)'), ctx);
    const group = model.items[1]!;
    if (group.kind !== 'group') throw new Error();
    group.items[0] = { kind: 'condition', field: 'priority', op: 'gte', value: 'P9' };
    expect(fromBuilder(model, ctx)).toEqual({
      ok: false,
      error: expect.stringMatching(/"P9" is not an option/),
      path: [1, 0],
    });
  });
});
