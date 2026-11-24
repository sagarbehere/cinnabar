import { describe, expect, it } from 'vitest';
import { asPropKey } from '@cinnabar/filter';
import {
  goneGroupingText,
  groupByWords,
  groupingOf,
  regroupedText,
  groupingProblems,
  groupLabel,
  groupOrderOf,
  groupPropertyOf,
  listGroupingOf,
  storedGroupField,
} from './grouping';
import { propertyDef } from './testing';

// [VIEW-18] A stored grouping is whatever sync or an import wrote (R-186): read, never trusted. ADR 212: a choice
// property (type `select`) groups too, read against the properties as they are now.
const schema = {
  properties: [
    propertyDef('priority', 'Priority', 'select', ['P1', 'P2', 'P3']),
    propertyDef('context', 'Context', 'multi_select', ['Laptop', 'Phone']),
    propertyDef('urgent', 'Urgent', 'boolean'),
    propertyDef('estimate', 'Estimate', 'duration'),
  ],
};
const none = { properties: [] };
const by = (field: string) => ({ group_by: { by: 'field', field } });

describe('a stored grouping', () => {
  it('[VIEW-18] reads as one a view may have, or none: never throws on what another device wrote', () => {
    expect(groupingOf({ group_by: { by: 'root' } }, none)).toEqual({ by: 'root' });
    expect(groupingOf(by('due_date'), none)).toEqual({ by: 'field', field: 'due_date' });
    for (const junk of [
      null,
      'root',
      7,
      [],
      { by: 'field' },
      { by: 'field', field: 5 },
      { by: 'field', field: 'energy' },
      { by: 'colour' },
    ]) {
      expect(groupingOf({ group_by: junk }, schema), JSON.stringify(junk)).toBeNull();
    }
    expect(groupingProblems(by('energy'), schema)).toHaveLength(1);
    expect(groupingProblems({ group_by: null }, schema)).toEqual([]);
  });

  it('[VIEW-18] ADR 212: a choice property groups; a multi-choice one, a yes/no, any other type or a key no property has doesn’t', () => {
    expect(groupingOf(by('priority'), schema)).toEqual({ by: 'field', field: 'priority' });
    expect(groupingProblems(by('priority'), schema)).toEqual([]);
    for (const field of ['context', 'urgent', 'estimate', 'title', 'nothing']) {
      expect(groupingOf(by(field), schema), field).toBeNull();
      expect(groupingProblems(by(field), schema), field).toEqual([
        'Views can be grouped by top-level task, do date, due date, deadline or a choice property.',
      ]);
    }
    // the property gone (deleted on another device, or no longer a choice): the view needs repair, read as ungrouped
    expect(groupingOf(by('priority'), none)).toBeNull();
    expect(
      groupingOf(by('priority'), { properties: [propertyDef('priority', 'Priority', 'multi_select', ['P1'])] }),
    ).toBeNull();
  });

  it('[VIEW-18] names the field it groups by, any text, for a rename and the view’s fields; nothing else names one', () => {
    expect(storedGroupField({ by: 'field', field: 'energy' })).toBe('energy');
    for (const other of [null, { by: 'root' }, { by: 'field', field: 5 }, 'field'])
      expect(storedGroupField(other)).toBeUndefined();
  });
});

describe('a grouping’s name (R-159)', () => {
  it('[VIEW-18] is one name: the editor’s picker shows it, the pill and the refusal say "by" it; a property by its name', () => {
    expect([
      groupLabel({ by: 'root' }, schema),
      groupLabel({ by: 'field', field: 'due_date' }, schema),
      groupLabel({ by: 'field', field: asPropKey('priority') }, schema),
    ]).toEqual(['Top-level task', 'Due date', 'Priority']);
  });
});

describe('what a list is grouped by, and the groups’ order', () => {
  it('[VIEW-18] a date, or a choice property with its option ids highest first; top-level task and none lay out no groups', () => {
    expect(listGroupingOf(by('do_date'), schema)).toEqual({ date: 'do_date' });
    expect(listGroupingOf(by('priority'), schema)).toEqual({ property: 'priority', options: ['o-p1', 'o-p2', 'o-p3'] });
    expect(groupPropertyOf(by('priority'), schema)?.key).toBe('priority');
    for (const v of [by('do_date'), { group_by: { by: 'root' } }, { group_by: null }, by('context')])
      expect(groupPropertyOf(v, schema)).toBeUndefined();
    expect(listGroupingOf({ group_by: { by: 'root' } }, schema)).toBeUndefined();
    expect(listGroupingOf({ group_by: null }, schema)).toBeUndefined();
  });

  it('[VIEW-18] date groups in date order, no value first; a choice property’s in option order, no value last (ADR 212)', () => {
    const days = ['2026-11-20', '', '2026-11-19'];
    expect([...days].sort(groupOrderOf({ date: 'do_date' }))).toEqual(['', '2026-11-19', '2026-11-20']);
    const order = groupOrderOf({ property: asPropKey('priority'), options: ['o-p1', 'o-p2', 'o-p3'] });
    expect(['', 'o-p3', 'o-p1', 'o-p2'].sort(order)).toEqual(['o-p1', 'o-p2', 'o-p3', '']);
    expect(order(null, 'o-p3')).toBeGreaterThan(0); // no value, read as null, last too
  });

  it('[VIEW-18] ADR 212’s amendment, point 10: either direction, “No value” first or last, for dates and properties alike', () => {
    const days = ['2026-11-20', '', '2026-11-19'];
    expect([...days].sort(groupOrderOf({ date: 'do_date', dir: 'desc' }))).toEqual(['', '2026-11-20', '2026-11-19']);
    expect([...days].sort(groupOrderOf({ date: 'do_date', empty: 'last' }))).toEqual(['2026-11-19', '2026-11-20', '']);
    const options = ['o-p1', 'o-p2', 'o-p3'];
    const values = ['', 'o-p3', 'o-p1', 'o-p2'];
    expect([...values].sort(groupOrderOf({ property: asPropKey('priority'), options, dir: 'desc' }))).toEqual([
      'o-p3',
      'o-p2',
      'o-p1',
      '',
    ]);
    expect(
      [...values].sort(groupOrderOf({ property: asPropKey('priority'), options, dir: 'desc', empty: 'first' })),
    ).toEqual(['', 'o-p3', 'o-p2', 'o-p1']);
  });

  it('[VIEW-18] point 10: the stored order is read tolerantly: a value this version can’t read is the default, never a repair', () => {
    expect(groupingOf({ group_by: { by: 'field', field: 'priority', dir: 'desc', empty: 'first' } }, schema)).toEqual({
      by: 'field',
      field: 'priority',
      dir: 'desc',
      empty: 'first',
    });
    expect(listGroupingOf({ group_by: { by: 'field', field: 'do_date', dir: 'desc' } }, schema)).toEqual({
      date: 'do_date',
      dir: 'desc',
    });
    const odd = { group_by: { by: 'field', field: 'priority', dir: 'sideways', empty: 3 } };
    expect(groupingOf(odd, schema)).toEqual({ by: 'field', field: 'priority' });
    expect(groupingProblems(odd, schema)).toEqual([]);
  });
});

describe('a grouping in words (ADR 212’s amendment, point 11)', () => {
  it('[UI-04] the pill’s “by …” and the step’s name, for a date, a property, top-level task and none', () => {
    expect(groupByWords({ by: 'field', field: asPropKey('priority') }, schema)).toBe('by priority');
    expect(groupByWords({ by: 'root' }, schema)).toBe('by top-level task');
    expect(groupByWords(null, schema)).toBeNull();
    expect(regroupedText('Today', { by: 'field', field: 'do_date' }, schema)).toBe('Today: grouped by do date');
    expect(regroupedText('Today', null, schema)).toBe('Today: not grouped');
  });
});

describe('a grouping gone', () => {
  const gone = { filter: schema, flagged: [] };
  it('[VIEW-18] ADR 212 decision 17: says why a field no longer groups the view, naming a deleted property by its key', () => {
    expect(goneGroupingText(by('energy'), gone)).toBe('Grouped by energy, which was deleted: shown ungrouped.');
    expect(goneGroupingText(by('context'), gone)).toBe(
      'Grouped by Context, which is no longer a choice: shown ungrouped.',
    );
    expect(goneGroupingText(by('tags'), gone)).toBe('Grouped by Tags, which can’t group a view: shown ungrouped.');
  });

  it('[VIEW-18] [PROP-22] says nothing for a property whose key the app now reserves: renamed, not gone', () => {
    expect(goneGroupingText(by('deleted_at'), { filter: none, flagged: [{ key: 'deleted_at' }] })).toBeUndefined();
  });

  it('[VIEW-18] says nothing for a grouping that reads, or one that names no field', () => {
    for (const g of [by('priority'), by('due_date'), { group_by: { by: 'root' } }, { group_by: null }, { group_by: 7 }])
      expect(goneGroupingText(g, gone), JSON.stringify(g)).toBeUndefined();
  });
});
