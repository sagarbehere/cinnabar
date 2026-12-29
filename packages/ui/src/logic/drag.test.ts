import type { OutlineItem } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { draggedSubtree, listDropAt, newParentKey } from './drag';
import { asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { buildRows, groupAbove, type RowOptions } from './rows';

// R-503: the rows are built as the list builds them (`buildRows`), never by hand.
const item = (id: string, depth: number, more: Partial<OutlineItem> = {}): OutlineItem => ({
  id,
  depth,
  matched: true,
  dimmed: false,
  ...more,
});
const base: RowOptions = { groupBy: null, collapsed: new Set(), titleOf: (id) => id, today: FIXTURE_TODAY };
// The mock (paper-drag-renest): Todo app > Evolu spike > (Raw SQL, iOS > (Force-quit, Simulate)), Relay, Headless; Home > Call.
const rows = buildRows(
  [
    item('app', 0),
    item('evolu', 1),
    item('sql', 2),
    item('ios', 2),
    item('quit', 3),
    item('pressure', 3),
    item('relay', 2),
    item('headless', 2),
    item('home', 0),
    item('call', 1),
  ],
  base,
);
const dragged = draggedSubtree(rows, ['headless']);
const at = (gap: number, depth: number, byHand = true, hovered = gap) =>
  listDropAt(rows, { gap, hovered, depth, byHand, dragged, ids: new Set(['headless']) });

describe('drag to re-nest', () => {
  it('[UI-18] the drop line after "Simulate storage pressure" nests under "iOS persistence test" as its new parent', () => {
    expect(at(6, 3)).toEqual({
      targetId: 'pressure',
      placement: 'after',
      parentId: 'ios',
      line: { index: 6, depth: 3 },
      siblings: true,
    });
    // Moving left changes the depth: a sibling of iOS (parent Evolu spike), then of Evolu spike.
    expect(at(6, 2)).toMatchObject({ targetId: 'relay', placement: 'before', parentId: 'evolu' });
    expect(at(6, 1)).toEqual(at(6, 2)); // Relay (depth 2) is below the gap: shallower isn't possible, so it clamps
    // Moving right under a leaf makes it the first child.
    expect(at(6, 4)).toEqual({
      targetId: 'pressure',
      placement: 'inside',
      parentId: 'pressure',
      line: { index: 6, depth: 4 },
      siblings: true,
    });
  });

  it('[UI-18] the dragged task and its subtree are not drop targets', () => {
    expect(draggedSubtree(rows, ['ios'])).toEqual(new Set(['ios', 'quit', 'pressure']));
    const d = draggedSubtree(rows, ['ios']);
    expect(listDropAt(rows, { gap: 5, hovered: 5, depth: 4, byHand: true, dragged: d, ids: new Set(d) })).toMatchObject(
      { targetId: 'sql', placement: 'inside' },
    );
    // After the last row of a branch: back out to the top level.
    expect(at(8, 0)).toMatchObject({ targetId: 'home', placement: 'before', parentId: null });
    expect(at(8, 1)).toMatchObject({ targetId: 'evolu', placement: 'after', parentId: 'app' });
  });

  it('[TREE-06] with a non-manual sort the drop only means "child of" the hovered row', () => {
    expect(at(3, 0, false, 2)).toEqual({
      targetId: 'sql',
      placement: 'inside',
      parentId: 'sql',
      line: { index: 3, depth: 3 },
      siblings: 'sorted',
    });
    expect(at(1, 0, false, 0)).toMatchObject({ targetId: 'app', placement: 'inside' }); // onto a top-level task's row
  });
});

describe('a drop and the "At a set time" section ([VIEW-20], ADR 203)', () => {
  // the section's heading, its two rows, the rest's heading, then the tree: "standup" drawn again under "evolu" (as
  // context of a match below it)
  const withSection = buildRows(
    [
      item('dentist', 0, { timed: true }),
      item('standup', 0, { timed: true }),
      item('evolu', 0),
      item('standup', 1),
      item('sql', 2),
      item('call', 0),
    ],
    base,
  );
  const drop = (gap: number, hovered: number, depth: number, moving: readonly string[]) =>
    listDropAt(withSection, {
      gap,
      hovered,
      depth,
      byHand: true,
      dragged: draggedSubtree(withSection, [...moving]),
      ids: new Set(moving),
    });

  it('[TREE-06] [VIEW-20] a section task dragged, or a drop on a section row or on either side of one, only changes the parent, saying why', () => {
    expect(drop(5, 4, 0, ['dentist'])).toMatchObject({
      targetId: 'evolu',
      placement: 'inside',
      parentId: 'evolu',
      siblings: 'by time',
    }); // dragged from the section
    expect(drop(2, 2, 0, ['call'])).toMatchObject({ targetId: 'standup', placement: 'inside', siblings: 'by time' }); // between two section rows
    expect(drop(3, 2, 0, ['call'])).toMatchObject({ targetId: 'standup', placement: 'inside', siblings: 'by time' }); // just below the section
    expect(drop(3, 3, 0, ['call'])).toBeNull(); // on the rest's heading, above its middle: beside the section, no task under the pointer
  });

  it('[TREE-06] [VIEW-20] below the rest’s heading, a drop is among the rest’s rows, never into the section', () => {
    expect(withSection[3]).toMatchObject({ kind: 'section', title: 'Any time' });
    expect(drop(4, 4, 0, ['call'])).toMatchObject({
      targetId: 'evolu',
      placement: 'before',
      parentId: null,
      siblings: true,
    }); // the gap under the heading: above the rest's first row, at the top level
    expect(drop(4, 3, 0, ['call'])).toMatchObject({ targetId: 'evolu', placement: 'before', siblings: true }); // the heading's lower half
    expect(drop(4, 4, 0, ['call'])).not.toHaveProperty('group');
  });

  it('[TREE-06] review D1, D6 of a5218e7: below the section, siblings as before, beside a section task’s own tree row too, and a parent dragged with one in its subtree', () => {
    expect(drop(7, 7, 0, ['sql'])).toMatchObject({
      targetId: 'call',
      placement: 'before',
      parentId: null,
      siblings: true,
    });
    expect(drop(5, 5, 1, ['call'])).toMatchObject({
      targetId: 'standup',
      placement: 'before',
      parentId: 'evolu',
      siblings: true,
    }); // before its tree row
    expect(drop(7, 7, 0, ['evolu'])).toMatchObject({ targetId: 'call', placement: 'before', siblings: true }); // "standup" is in its subtree, not picked up
    expect(
      listDropAt(withSection, {
        gap: 4,
        hovered: 4,
        depth: 0,
        byHand: false,
        dragged: new Set(['call']),
        ids: new Set(['call']),
      }),
    ).toMatchObject({ siblings: 'sorted' });
  });
});

describe('a drop in a grouped list (ADR 212)', () => {
  // Grouped by priority: P1's rows, P2's, then "No value"; the headings carry the group's option ('' none).
  const options = ['o-p1', 'o-p2', 'o-p3'];
  const order = (a: string, b: string) =>
    (a === '' ? options.length : options.indexOf(a)) - (b === '' ? options.length : options.indexOf(b));
  const byPriority: RowOptions = {
    ...base,
    groupBy: { by: 'field', field: asPropKey('priority') },
    groupOptions: options.map((id) => ({ id, label: id.slice(2).toUpperCase() })),
  };
  const inGroup = (id: string, group: string, depth = 0) => item(id, depth, { groupValue: group });
  const grouped = buildRows(
    [inGroup('a', 'o-p1'), inGroup('b', 'o-p1'), inGroup('c', 'o-p2'), inGroup('d', '')],
    byPriority,
  );
  const drop = (gap: number, byHand = true) =>
    listDropAt(grouped, {
      gap,
      hovered: gap,
      depth: 0,
      byHand,
      dragged: draggedSubtree(grouped, ['a']),
      ids: new Set(['a']),
    });

  it('[TREE-06] [VIEW-18] carries the group its line is drawn in: among a group’s rows, at its end, under “No value”', () => {
    expect(drop(4)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // above C, under P2's heading
    expect(drop(7)).toMatchObject({ targetId: 'd', group: '' }); // the list's end: No value
    expect(drop(4, false)).toMatchObject({ placement: 'inside', targetId: 'c', group: 'o-p2' }); // sorted: only inside, its group
    expect(groupAbove(grouped, 0)).toBeUndefined(); // above every heading
  });

  it('[TREE-06] the owner, 2026-11-20: sorted by fields, a choice property’s heading takes a drop that only sets the value', () => {
    const onHeading = (hovered: number, headingDrops: boolean) =>
      listDropAt(grouped, {
        gap: hovered,
        hovered,
        depth: 0,
        byHand: false,
        dragged: draggedSubtree(grouped, ['a']),
        ids: new Set(['a']),
        headingDrops,
      });
    expect(onHeading(3, true)).toMatchObject({ group: 'o-p2', heading: { title: 'P2' } });
    expect(onHeading(5, true)).toMatchObject({ group: '', heading: { title: 'No value' } });
    expect(onHeading(3, false)).toBeNull(); // a view whose groups take no drop (ungrouped by a choice or a date): nothing to drop on
    expect(
      listDropAt(grouped, {
        gap: 3,
        hovered: 3,
        depth: 0,
        byHand: true,
        dragged: draggedSubtree(grouped, ['a']),
        ids: new Set(['a']),
        headingDrops: true,
      }),
    ).not.toHaveProperty('heading'); // by hand: the gap places it
  });

  it('[TREE-06] ADR 212 point 13 (B-176): sorted by fields, a drop on another group’s row sets the value alone; on its own group’s, it nests', () => {
    const onRow = (hovered: number, headingDrops = true) =>
      listDropAt(grouped, {
        gap: hovered,
        hovered,
        depth: 0,
        byHand: false,
        dragged: draggedSubtree(grouped, ['a']),
        ids: new Set(['a']),
        headingDrops,
      });
    expect(onRow(4)).toMatchObject({ group: 'o-p2', heading: { title: 'P2' } }); // C, in P2: the value alone
    expect(onRow(6)).toMatchObject({ group: '', heading: { title: 'No value' } }); // D, under "No value"
    expect(onRow(2)).toMatchObject({ targetId: 'b', placement: 'inside', group: 'o-p1' }); // B, in A's own group: nests
    expect(onRow(2)).not.toHaveProperty('heading');
    expect(onRow(4, false)).toMatchObject({ targetId: 'c', placement: 'inside' }); // groups that take no drop: nests, as before
    expect(
      listDropAt(grouped, {
        gap: 4,
        hovered: 4,
        depth: 0,
        byHand: true,
        dragged: draggedSubtree(grouped, ['a']),
        ids: new Set(['a']),
        headingDrops: true,
      }),
    ).not.toHaveProperty('heading'); // by hand: placed where dropped
  });

  it('[TREE-06] ADR 266 decision 2: tasks dragged from two groups and dropped on a row of one move into it; dragged from one alone, it nests', () => {
    const onB = (ids: string[]) =>
      listDropAt(grouped, {
        gap: 2,
        hovered: 2,
        depth: 0,
        byHand: false,
        dragged: draggedSubtree(grouped, ids),
        ids: new Set(ids),
        headingDrops: true,
      });
    expect(onB(['a', 'c'])).toMatchObject({ group: 'o-p1', heading: { title: 'P1' } }); // C isn't in P1: they move into it
    expect(onB(['a'])).toMatchObject({ targetId: 'b', placement: 'inside' }); // all in P1 already: nests under B
    expect(onB(['a', 'not-drawn'])).toMatchObject({ targetId: 'b', placement: 'inside' }); // one not drawn decides nothing
  });

  it('[TREE-06] [VIEW-18] ADR 212 (a): an empty group’s heading takes a drop: by hand, to the top level after the top-level task above it; with none above, or sorted, the value alone', () => {
    // while dragging: P1 empty at the top, P2 with C (and its subtask E), P3 empty, then "No value" with D
    const dragging = buildRows([inGroup('c', 'o-p2'), inGroup('e', 'o-p2', 1), inGroup('d', '')], {
      ...byPriority,
      emptyGroups: { values: ['o-p1', 'o-p3'], order },
    });
    const on = (hovered: number, byHand = true, depth = 0) =>
      listDropAt(dragging, {
        gap: hovered,
        hovered,
        depth,
        byHand,
        dragged: draggedSubtree(dragging, ['d']),
        ids: new Set(['d']),
        headingDrops: true,
      });
    expect(on(4)).toMatchObject({ targetId: 'c', placement: 'after', parentId: null, group: 'o-p3' }); // after C (E is deeper), at the top level
    expect(on(4)).not.toHaveProperty('heading');
    expect(on(4, true, 2)).toMatchObject({ targetId: 'c', placement: 'after', parentId: null, group: 'o-p3' }); // however far right: the top level
    expect(on(0)).toMatchObject({ group: 'o-p1', heading: { title: 'P1' } }); // nothing above: the value alone
    expect(on(4, false)).toMatchObject({ group: 'o-p3', heading: { title: 'P3' } }); // sorted by fields: the value alone, as any heading
    expect(on(1)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // a heading with rows: B-171's, the top of its group
  });

  it('[TREE-06] B-171: sorted by hand, a drop aimed at a choice property’s heading, either half, lands at the top of its own group, not at the end of the group above', () => {
    const aimed = (gap: number, hovered: number, headingDrops = true) =>
      listDropAt(grouped, {
        gap,
        hovered,
        depth: 0,
        byHand: true,
        dragged: draggedSubtree(grouped, ['a']),
        ids: new Set(['a']),
        headingDrops,
      });
    expect(aimed(3, 3)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // its top half: the gap above it
    expect(aimed(4, 3)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // its bottom half
    expect(aimed(5, 5)).toMatchObject({ targetId: 'd', placement: 'before', group: '' }); // "No value"'s
    expect(aimed(3, 2)).toMatchObject({ targetId: 'b', placement: 'after', group: 'o-p1' }); // aimed at the row above: the end of P1, as before
    expect(aimed(3, 3, false)).toMatchObject({ group: 'o-p1' }); // a date heading: unchanged (ADR 212: date groups take no value)
  });

  it('[TREE-06] an ungrouped list, or under the “At a set time” section, carries no group', () => {
    expect(at(6, 3)).not.toHaveProperty('group');
    expect(groupAbove(buildRows([item('x', 0, { timed: true })], byPriority), 2)).toBeUndefined();
  });
});

describe('[UI-18] the new parent lit (ADR 212’s amendment of 2026-11-23, decision 16)', () => {
  it('[UI-18] [UI-54] only the parent’s row above the drop line is lit, not its copy in another group', () => {
    const rows = [
      { kind: 'group', key: 'h:p1' },
      { kind: 'task', id: 'app', key: 'app@p1' },
      { kind: 'task', id: 'spike', key: 'spike@p1' },
      { kind: 'group', key: 'h:p2' },
      { kind: 'task', id: 'app', key: 'app@p2' },
      { kind: 'task', id: 'call', key: 'call@p2' },
    ];
    expect(newParentKey(rows, 'app', 6)).toBe('app@p2'); // the line under "call", in P2
    expect(newParentKey(rows, 'app', 3)).toBe('app@p1'); // the line under "spike", in P1
    expect(newParentKey(rows, null, 3)).toBeNull(); // to the top level: nothing lit
  });
});
