import type { OutlineItem } from '@cinnabar/core';
import { asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { entryAnchorIn, entryGroupAt, entryGroupOf, reopenedGroup, taskGroupIn } from './entry-group';
import { buildRows, type RowOptions } from './rows';

// R-506: the entry row's group, read from rows built as the list builds them. P1: a (its subtask a1); P3: c; "No value": d;
// "Call" in the "At a set time" section, drawn also in P3 (as context) and its value P1; "Solo" only in the section, its value P2.
const options = ['p1', 'p2', 'p3'];
const order = (a: string, b: string) => (a === '' ? 9 : options.indexOf(a)) - (b === '' ? 9 : options.indexOf(b));
const base: RowOptions = {
  groupBy: { by: 'field', field: asPropKey('priority') },
  groupOptions: options.map((id) => ({ id, label: id.toUpperCase() })),
  collapsed: new Set(),
  titleOf: (id) => id,
  today: FIXTURE_TODAY,
};
const at = (id: string, groupValue: string, more: Partial<OutlineItem> = {}): OutlineItem => ({
  id,
  depth: 0,
  matched: true,
  dimmed: false,
  groupValue,
  ...more,
});
const rows = buildRows(
  [
    at('call', '', { timed: true, taskGroup: 'p1' }),
    at('solo', '', { timed: true, taskGroup: 'p2' }),
    at('a', 'p1'),
    at('a1', 'p1', { depth: 1 }),
    at('call', 'p3', { dimmed: true, matched: false }),
    at('c', 'p3'),
    at('d', ''),
  ],
  base,
);
const keyFor = (id: string) => id; // no copy selected: the tree's

describe('the entry row’s group (ADR 212, R-506)', () => {
  it('[CMD-29] [VIEW-18] a new top-level task’s row goes at its group’s heading or end; a group not drawn, where it will be', () => {
    expect(entryAnchorIn(rows, 'p1', 'first', order)).toBe('h:p1');
    expect(entryAnchorIn(rows, 'p1', 'last', order)).toBe('a1@p1');
    expect(entryAnchorIn(rows, 'p2', 'last', order)).toBe('a1@p1'); // P2 has no rows: after P1's
    expect(entryAnchorIn(rows, '', 'last', order)).toBe('d@');
  });

  it('[CMD-29] [VIEW-18] [VIEW-20] a task’s group: its row’s; a section task’s, its tree copy’s, else its value’s (B-168)', () => {
    const groupOf = (id: string) => taskGroupIn(rows, keyFor, id);
    expect(['a', 'a1', 'c', 'd', 'call', 'solo'].map(groupOf)).toEqual(['p1', 'p1', 'p3', '', 'p3', 'p2']);
    expect(taskGroupIn(rows, () => '~call', 'call')).toBe('p3'); // its section row selected: still the tree's copy
  });

  it('[CMD-29] the group a row opens in: a top-level task’s, the landing one; below or under a task, that task’s; reopened, the task it follows’', () => {
    const groupOf = (id: string) => taskGroupIn(rows, keyFor, id);
    expect(entryGroupAt('task', 'c', 'p1', groupOf)).toEqual({ group: 'p1' });
    expect(entryGroupAt('below', 'c', 'p1', groupOf)).toEqual({ group: 'p3' });
    expect(entryGroupAt('subtask', 'a', undefined, groupOf)).toEqual({ group: 'p1' });
    expect(entryGroupAt('task', null, undefined, groupOf)).toEqual({});
    expect(reopenedGroup({ after: 'c' }, null, 'p1', groupOf)).toEqual({ group: 'p3' });
    expect(reopenedGroup('last', 'a', 'p2', groupOf)).toEqual({ group: 'p1' }); // its parent's
    expect(reopenedGroup('last', null, 'p2', groupOf)).toEqual({ group: 'p2' }); // the landing group
  });

  it('[CMD-29] the group its task takes: the one it was opened in, else the heading above where it is drawn', () => {
    expect(entryGroupOf({ group: 'p3' }, { anchorKey: 'a1@p1' }, rows)).toBe('p3');
    expect(entryGroupOf({}, { anchorKey: 'a1@p1' }, rows)).toBe('p1');
    expect(entryGroupOf({}, { anchorKey: '~solo' }, rows)).toBeUndefined(); // under the section's heading: no group
    expect(entryGroupOf(null, { anchorKey: 'a1@p1' }, rows)).toBeUndefined();
  });
});
