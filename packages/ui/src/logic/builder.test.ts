import { parseFilter, type SchemaContext } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { conditionText, fromBuilder, opLabel, toBuilder } from './builder';

const ctx: SchemaContext = {
  properties: [
    { id: 'p', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: `o-${l}`, label: l })) },
    { id: 'e', key: 'estimate', type: 'duration' },
    { id: 'w', key: 'waiting_on', type: 'text' },
  ],
  tasks: { idsByTitle: (t) => (t === 'Todo app' ? ['t1'] : []), titleOf: (id) => (id === 't1' ? 'Todo app' : undefined) },
};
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
      { kind: 'condition', field: 'do_date', op: 'within', value: 'this_week' },
      { kind: 'condition', field: 'status', op: 'eq', value: 'open' },
      {
        kind: 'group', mode: 'any', items: [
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

  it('turns typed values into filter text, quoting where needed', () => {
    expect(conditionText({ kind: 'condition', field: 'tags', op: 'has_any', value: '#work, deep work' }, ctx)).toBe('tags has_any [work, "deep work"]');
    expect(conditionText({ kind: 'condition', field: 'do_date', op: 'within', value: 'next 7d' }, ctx)).toBe('do within next 7d');
    expect(conditionText({ kind: 'condition', field: 'waiting_on', op: 'contains', value: 'the bank' }, ctx)).toBe('waiting_on contains "the bank"');
    expect(conditionText({ kind: 'condition', field: 'do_date', op: 'is_empty', value: '' }, ctx)).toBe('no do');
  });

  it('points at the row that doesn’t parse', () => {
    const model = toBuilder(parse('open & (priority >= P2 | #x)'), ctx);
    const group = model.items[1]!;
    if (group.kind !== 'group') throw new Error();
    group.items[0] = { kind: 'condition', field: 'priority', op: 'gte', value: 'P9' };
    expect(fromBuilder(model, ctx)).toEqual({ ok: false, error: expect.stringMatching(/"P9" is not an option/), path: [1, 0] });
  });
});
