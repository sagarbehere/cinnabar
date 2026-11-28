import { asPropId, asPropKey, compileFilter, parseFilter, readConditionValue, validateFilter } from '@cinnabar/filter';
import {
  sentence,
  CREATING_HELP_VIEW,
  notAnOption,
  notAValueNote,
  parseQuickEntry,
  parseValue,
  ruleActionLabel,
  ruleFields,
} from '@cinnabar/core';
import { readFileSync } from 'node:fs';
import { codeOf } from '../../../../scripts/lib/comments';
import { describe, expect, it } from 'vitest';
import {
  ENTER_A_VALUE,
  fieldLabel,
  filterFields,
  filterSql,
  filterTextProblem,
  groupOption,
  groupingOfOption,
  groupOptions,
  groupOrderChoices,
  ruleFromRow,
  ruleRow,
  sortableFields,
  sqlText,
} from './editor';
import { typedValueItems } from './fields';
import { EDITOR_CONTEXT } from '../testing';

const ctx = EDITOR_CONTEXT;

describe('the view editor’s field lists (ADR 068)', () => {
  const named = {
    properties: [{ id: asPropId('w'), key: asPropKey('waiting_on'), name: 'Waiting on', type: 'text' as const }],
  };

  it('[UI-21] filters, sorts and rules list the built-ins by label and properties by name, storing the key', () => {
    const label = (list: { name: string; label: string }[], name: string) => list.find((f) => f.name === name)?.label;
    for (const list of [filterFields(named), sortableFields(named), ruleFields(named)]) {
      expect(label(list, 'due_date')).toBe('Due date');
      expect(label(list, 'waiting_on')).toBe('Waiting on');
    }
    expect(label(filterFields(named), 'inbox')).toBe('Inbox');
    // the filter review's item 1y (f): every built-in a filter's text can name, those it left out among them
    expect(
      ['do_time', 'parent_id', 'depth', 'open_child_count', 'created_by'].map((f) => label(filterFields(named), f)),
    ).toEqual(['Do time', 'Parent', 'Depth', 'Open subtasks', 'Created by']);
    expect(label(ruleFields(named), 'someday')).toBe('Someday');
    expect(fieldLabel(named, 'child_count')).toBe('Subtasks');
    expect(fieldLabel(named, 'nonexistent')).toBe('nonexistent');
  });

  it('[UI-21] a view groups by nothing, top-level tasks, a built-in date, or each choice property by its name (ADR 212)', () => {
    const named = {
      properties: EDITOR_CONTEXT.properties.map((p) => ({ ...p, name: sentence(p.key) })),
    };
    expect(groupOptions(named)).toEqual([
      { value: '', label: 'None' },
      { value: 'root', label: 'Top-level task' },
      { value: 'do_date', label: 'Do date' },
      { value: 'due_date', label: 'Due date' },
      { value: 'deadline', label: 'Deadline' },
      { value: 'property:priority', label: 'Priority' },
      { value: 'property:energy', label: 'Energy' },
    ]); // not Context (multi-choice), Urgent (yes/no) or the others
  });

  it('[VIEW-18] each option is a grouping and back; anything else is no grouping', () => {
    for (const { value } of groupOptions(EDITOR_CONTEXT))
      expect(groupOption(groupingOfOption(value, EDITOR_CONTEXT))).toBe(value);
    expect(groupingOfOption('due_date', EDITOR_CONTEXT)).toEqual({ by: 'field', field: 'due_date' });
    expect(groupingOfOption('property:priority', EDITOR_CONTEXT)).toEqual({ by: 'field', field: 'priority' });
    for (const other of ['priority', 'property:context', 'property:gone', 'property:'])
      expect(groupingOfOption(other, EDITOR_CONTEXT), other).toBeNull();
  });

  it('[UI-21] [VIEW-18] ADR 212’s amendment, point 10: the order choices in the grouping’s words, each at its default until set', () => {
    const labels = (g: Parameters<typeof groupOrderChoices>[0]) => {
      const c = groupOrderChoices(g, EDITOR_CONTEXT);
      return c && [c.dir, c.dirs.map((d) => d.label), c.empty, c.empties.map((e) => e.label)];
    };
    const options = EDITOR_CONTEXT.properties.find((p) => p.key === 'priority')!.options!;
    expect(labels({ by: 'field', field: 'do_date' })).toEqual([
      'asc',
      ['Earliest first', 'Latest first'],
      'first',
      ['No value first', 'No value last'],
    ]);
    expect(labels({ by: 'field', field: asPropKey('priority'), dir: 'desc' })).toEqual([
      'desc',
      [`${options[0]!.label} first`, `${options.at(-1)!.label} first`],
      'last',
      ['No value first', 'No value last'],
    ]);
    expect(labels({ by: 'root' })).toBeNull();
    expect(labels(null)).toBeNull();
    const bare = { properties: [{ ...EDITOR_CONTEXT.properties.find((p) => p.key === 'priority')!, options: [] }] };
    expect(groupOrderChoices({ by: 'field', field: asPropKey('priority') }, bare)?.dirs.map((d) => d.label)).toEqual([
      'In option order',
      'Reversed',
    ]); // review F4 of 90d51e0
  });
});

describe('view editor SQL tab and rules', () => {
  it('[UI-41] the SQL tab shows the compiled filter, and editing it gives a valid raw fragment', () => {
    for (const text of [
      'do in this_week & open & (#work | priority >= P2)',
      'estimate < 1h & title contains "it\'s"',
      'no deadline',
      '',
    ]) {
      const r = parseFilter(text, ctx);
      if (!r.ok) throw new Error(r.error.message);
      const sql = sqlText(compileFilter(r.filter, ctx));
      expect(sql).not.toContain('?');
      expect(validateFilter({ sql }, ctx), `${text} → ${sql}`).toEqual([]);
    }
  });

  it('[UI-41] a filter that doesn’t read shows its problem in the SQL box in the validator’s words, never an exception’s', () => {
    const gone = { field: 'mood', op: 'eq' as const, value: 'high' }; // a property deleted since (none of the fixture's) (a view that needs repair)
    expect(filterSql(gone, ctx)).toBe(validateFilter(gone, ctx)[0]?.message);
    expect(filterSql(gone, ctx)).toBe('Unknown field "mood".');
    expect(filterSql({ all: [] }, ctx)).toBe('1');
  });

  it('[UI-41] "Show SQL" fills in only real parameters: a ? inside a string or a quoted name stays (R-08)', () => {
    const sql = sqlText({ sql: '[a?] = ? AND `b?` = ? AND "c?" = \'d?\'', params: [1, "it's"] });
    expect(sql).toBe("[a?] = 1 AND `b?` = 'it''s' AND \"c?\" = 'd?'");
    expect(sqlText({ sql: '? < ?', params: [1e-7, 1e21] })).toBe('0.0000001 < 1000000000000000000000'); // [FILT-18] refuses `1e-7` (R-130)
  });

  it('[PROP-21] a yes/no rule reads yes/no/true/false and shows yes/no (ADR 071)', () => {
    const bctx = ctx; // the fixture's Urgent (R-338)
    expect(ruleFromRow(bctx, { field: 'urgent', action: 'set', value: 'Yes' })).toEqual({
      ok: true,
      rule: { field: 'urgent', action: 'set', value: true },
    });
    expect(ruleFromRow(bctx, { field: 'urgent', action: 'set', value: 'false' })).toEqual({
      ok: true,
      rule: { field: 'urgent', action: 'set', value: false },
    });
    expect(ruleRow(bctx, { field: 'urgent', action: 'set', value: false }).value).toBe('no');
    // A multi-select rule holds one option (review F1: showing it threw).
    const mctx = ctx; // the fixture's Context, its options by `fixtureOptionId` (R-338)
    expect(ruleRow(mctx, { field: 'context', action: 'add', value: 'o-phone' }).value).toBe('Phone');
  });

  it('[PROP-18] a rule on a property that was deleted shows its value as “?”, never the option id it stored (ADR 098)', () => {
    expect(ruleRow(ctx, { field: 'mood', action: 'set', value: 'o-high-stored-option-id' })).toEqual({
      field: 'mood',
      action: 'set',
      value: '?',
    });
  });

  it('[PROP-18] the Text tab says why a filter doesn’t read, as it does for the text a view needing repair opens with (ADR 098)', () => {
    expect(filterTextProblem('open & priority = P1', ctx)).toBeNull();
    expect(filterTextProblem('open & mood = ?', ctx)).toMatch(/mood/);
  });

  it('[PROP-20] every entry point reads the same text to the same value: the codec, quick entry, the rule editor, the picker (R-02)', () => {
    const props = [
      { id: asPropId('n'), key: asPropKey('points'), name: 'Points', type: 'number' as const, options: [] },
      { id: asPropId('d'), key: asPropKey('estimate'), name: 'Estimate', type: 'duration' as const, options: [] },
      { id: asPropId('b'), key: asPropKey('urgent'), name: 'Urgent', type: 'boolean' as const, options: [] },
      {
        id: asPropId('s'),
        key: asPropKey('energy'),
        name: 'Energy',
        type: 'select' as const,
        options: [{ id: 'o-high', label: 'High' }],
      },
    ].map((p, i) => ({ ...p, default_value: null, show_as_chip: false, inherited: false, order_key: `a${i}` }));
    const rctx = {
      properties: props.map((p) => ({ id: p.id, key: p.key, name: p.name, type: p.type, options: p.options })),
    };
    for (const [key, text, value] of [
      ['points', '3', 3],
      ['estimate', '1h 30m', 90],
      ['urgent', 'Yes', true],
      ['energy', 'high', 'o-high'],
    ] as const) {
      const p = props.find((x) => x.key === key)!;
      expect(parseValue(p, text), `codec ${key}`).toEqual(value);
      expect(
        parseQuickEntry(`Task /${p.name} ${text}`, { properties: props, today: '2026-10-11', weekStart: 1 }).values
          .props[key],
        `quick entry ${key}`,
      ).toEqual(value);
      expect(ruleFromRow(rctx, { field: key, action: 'set', value: text }), `rule ${key}`).toEqual({
        ok: true,
        rule: { field: key, action: 'set', value },
      });
      expect(typedValueItems(p, text)[0], `picker ${key}`).toMatchObject({ pick: { kind: 'set', text } });
    }
  });

  it('[PROP-20] [DROP-06] B-121, review F1 of cfd06fb: a rule adding an option whose label holds a comma is shown as its label and read back', () => {
    const level = {
      id: asPropId('m'),
      key: asPropKey('level'),
      name: 'Level',
      type: 'multi_select' as const,
      options: [{ id: 'o-lr', label: 'Low, really' }],
    };
    const rctx = { properties: [level] };
    const rule = { field: 'level', action: 'add' as const, value: 'o-lr' };
    expect(ruleRow(rctx, rule).value).toBe('Low, really');
    expect(ruleFromRow(rctx, ruleRow(rctx, rule))).toEqual({ ok: true, rule });
  });

  it('[UI-13] a duration rule shows as 1h 30m, and reads back (ADR 071)', () => {
    const row = ruleRow(ctx, { field: 'estimate', action: 'set', value: 90 });
    expect(row.value).toBe('1h 30m');
    expect(ruleFromRow(ctx, row)).toEqual({ ok: true, rule: { field: 'estimate', action: 'set', value: 90 } });
  });

  it('[DROP-08] a date rule takes a real date or a relative one, read as filter reads it (ADR 119); nothing else', () => {
    // Q71: core's check of a rule's value says why, the field by its label; a range is no date for a rule (review F1 of ef46c2d).
    for (const value of ['2026-02-31', 'soon', 'next 7d', 'this_week']) {
      // [FILT-27] a span after = is a filter's (its days), never a rule's one date
      expect(readConditionValue(ctx, 'do_date', 'eq', value).ok, value).toBe(
        value === 'next 7d' || value === 'this_week',
      );
      expect(ruleFromRow(ctx, { field: 'do_date', action: 'set', value }), value).toEqual({
        ok: false,
        error: 'Do date needs a date (YYYY-MM-DD) or a relative date.',
      });
    }
  });

  it('[PROP-20] a rule’s value that isn’t one says why in the readers’ own words (Q71, R-133)', () => {
    const typed = {
      properties: [...ctx.properties, { id: asPropId('p-points'), key: asPropKey('points'), type: 'number' as const }],
    }; // the fixture has no number: Points, as filter's own tests add it
    const error = (field: string, value: string) => {
      const r = ruleFromRow(typed, { field, action: 'set', value });
      return r.ok ? null : r.error;
    };
    expect([error('points', 'many'), error('estimate', 'soon'), error('urgent', 'maybe')]).toEqual([
      notAValueNote('number'),
      notAValueNote('duration'),
      notAValueNote('boolean'),
    ]);
    expect(error('priority', 'P9')).toBe(notAnOption('P9', fieldLabel(typed, 'priority'))); // the property by its name
    expect(error('status', 'maybe')).toBe('Status needs open or done.');
    expect(error('points', '  ')).toBe(ENTER_A_VALUE);
  });

  it('[DROP-08] rule rows parse to stored rules, and back', () => {
    const cases = [
      [
        { field: 'do_date', action: 'set', value: 'today' },
        { field: 'do_date', action: 'set', value: { rel: 'today' } },
      ],
      [
        { field: 'deadline', action: 'set_if_empty', value: 'end_of_week' },
        { field: 'deadline', action: 'set_if_empty', value: { rel: 'end_of_week' } },
      ],
      [
        { field: 'do_date', action: 'set', value: 'today+3d' },
        { field: 'do_date', action: 'set', value: { rel: { offsetDays: 3 } } },
      ],
      [
        { field: 'due_date', action: 'set', value: 'today-2d' },
        { field: 'due_date', action: 'set', value: { rel: { offsetDays: -2 } } },
      ],
      [
        { field: 'do_date', action: 'set', value: 'tomorrow' },
        { field: 'do_date', action: 'set', value: { rel: 'tomorrow' } },
      ],
      [
        { field: 'do_date', action: 'set', value: '2026-10-03' },
        { field: 'do_date', action: 'set', value: '2026-10-03' },
      ],
      [
        { field: 'tags', action: 'add', value: '#Work' },
        { field: 'tags', action: 'add', value: 'work' },
      ],
      [
        { field: 'priority', action: 'set', value: 'p2' },
        { field: 'priority', action: 'set', value: 'o-p2' },
      ],
      [
        { field: 'estimate', action: 'set', value: '1h 30m' },
        { field: 'estimate', action: 'set', value: 90 },
      ],
      [
        { field: 'deadline', action: 'clear', value: '' },
        { field: 'deadline', action: 'clear' },
      ],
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
    // The view editor and the parts split from it (R-158): its Layout and its drop rules.
    const editor = ['ViewEditor', 'ViewLayout', 'DropRulesEditor']
      .map((c) => codeOf(`${c}.vue`, readFileSync(new URL(`../components/${c}.vue`, import.meta.url), 'utf8')))
      .join('\n');
    const quoted = CREATING_HELP_VIEW.rows.flatMap((r) =>
      [...r.meaning.matchAll(/“([^”]+)”/g)].map((m) => (m[1] as string).replace(/\u00a0/g, ' ')),
    );
    expect(quoted).toEqual(['When a task is added or dropped here', '+ Add rule', 'set if empty']);
    for (const q of quoted) expect(editor.includes(q) || ruleActionLabel('set_if_empty') === q, q).toBe(true);
  });
});
