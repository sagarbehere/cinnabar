import { compileFilter, parseFilter, validateFilter, type CompileContext } from '@cinnabar/filter';
import { CREATING_HELP_VIEW } from '@cinnabar/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ruleActionLabel, ruleFromRow, ruleRow, sqlText } from './editor';

const ctx: CompileContext = {
  properties: [
    { id: 'p', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: `o-${l}`, label: l })) },
    { id: 'e', key: 'estimate', type: 'duration' },
  ],
  today: '2026-09-27',
  weekStart: 1,
};

describe('view editor SQL tab and rules', () => {
  it('[UI-41] the SQL tab shows the compiled filter, and editing it gives a valid raw fragment', () => {
    for (const text of ['do in this_week & open & (#work | priority >= P2)', 'estimate < 1h & title contains "it\'s"', 'no deadline', '']) {
      const r = parseFilter(text, ctx);
      if (!r.ok) throw new Error(r.error.message);
      const sql = sqlText(compileFilter(r.filter, ctx));
      expect(sql).not.toContain('?');
      expect(validateFilter({ sql }, ctx), `${text} → ${sql}`).toEqual([]);
    }
  });

  it('[DROP-08] rule rows parse to stored rules, and back', () => {
    const cases = [
      [{ field: 'do_date', action: 'set', value: 'today' }, { field: 'do_date', action: 'set', value: { rel: 'today' } }],
      [{ field: 'deadline', action: 'set_if_empty', value: 'end_of_week' }, { field: 'deadline', action: 'set_if_empty', value: { rel: 'end_of_week' } }],
      [{ field: 'do_date', action: 'set', value: 'today+3d' }, { field: 'do_date', action: 'set', value: { rel: { offsetDays: 3 } } }],
      [{ field: 'tags', action: 'add', value: '#Work' }, { field: 'tags', action: 'add', value: 'work' }],
      [{ field: 'priority', action: 'set', value: 'p2' }, { field: 'priority', action: 'set', value: 'o-P2' }],
      [{ field: 'estimate', action: 'set', value: '1h 30m' }, { field: 'estimate', action: 'set', value: 90 }],
      [{ field: 'deadline', action: 'clear', value: '' }, { field: 'deadline', action: 'clear' }],
    ] as const;
    for (const [row, rule] of cases) {
      expect(ruleFromRow(ctx, row)).toEqual({ ok: true, rule });
      expect(ruleFromRow(ctx, ruleRow(ctx, rule))).toEqual({ ok: true, rule });
    }
    expect(ruleFromRow(ctx, { field: 'priority', action: 'set', value: 'P9' })).toMatchObject({ ok: false });
    expect(ruleFromRow(ctx, { field: 'tags', action: 'set', value: 'x' })).toMatchObject({ ok: false });
    expect(ruleFromRow(ctx, { field: 'do_date', action: 'set', value: 'someday' })).toMatchObject({ ok: false });
  });
});

describe('Help → Creating tasks, "In a view"', () => {
  it('[UI-71] the words it quotes are the view editor’s own', () => {
    const editor = readFileSync(new URL('../components/ViewEditor.vue', import.meta.url), 'utf8');
    const quoted = CREATING_HELP_VIEW.rows.flatMap((r) => [...r.meaning.matchAll(/“([^”]+)”/g)].map((m) => (m[1] as string).replace(/\u00a0/g, ' ')));
    expect(quoted).toEqual(['When a task is added or dropped here', '+ Add rule', 'set if empty']);
    for (const q of quoted) expect(editor.includes(q) || ruleActionLabel('set_if_empty') === q, q).toBe(true);
  });
});
