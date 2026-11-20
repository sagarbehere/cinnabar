import type { OutlineItem } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { draggedSubtree, listDropAt } from './drag';
import { groupAbove, type ListRow } from './rows';

const item = (id: string, depth: number): OutlineItem => ({ id, depth, dimmed: false }) as OutlineItem;
const task = (id: string, depth: number): ListRow => ({ kind: 'task', key: id, id, depth, item: item(id, depth), hasChildren: false, expanded: true });
// The mock (paper-drag-renest): Todo app heading, Evolu spike > (Raw SQL, iOS > (Force-quit, Simulate)), Relay, Headless; Home heading.
const rows: ListRow[] = [
  { kind: 'heading', key: 'h:app', title: 'Todo app', taskId: 'app' },
  task('evolu', 0), task('sql', 1), task('ios', 1), task('quit', 2), task('pressure', 2), task('relay', 1), task('headless', 1),
  { kind: 'heading', key: 'h:home', title: 'Home', taskId: 'home' },
  task('call', 0),
];
const dragged = draggedSubtree(rows, ['headless']);
const at = (gap: number, depth: number, byHand = true, hovered = gap) => listDropAt(rows, { gap, hovered, depth, byHand, dragged, ids: new Set(['headless']) });

describe('drag to re-nest', () => {
  it('[UI-18] the drop line after "Simulate storage pressure" nests under "iOS persistence test" as its new parent', () => {
    expect(at(6, 2)).toEqual({ targetId: 'pressure', placement: 'after', parentId: 'ios', line: { index: 6, depth: 2 }, siblings: true });
    // Moving left changes the depth: a sibling of iOS (parent Evolu spike), then of Evolu spike.
    expect(at(6, 1)).toMatchObject({ targetId: 'relay', placement: 'before', parentId: 'evolu' });
    expect(at(6, 0)).toEqual(at(6, 1)); // Relay (depth 1) is below the gap: shallower isn't possible, so it clamps
    // Moving right under a leaf makes it the first child.
    expect(at(6, 3)).toEqual({ targetId: 'pressure', placement: 'inside', parentId: 'pressure', line: { index: 6, depth: 3 }, siblings: true });
  });

  it('[UI-18] the dragged task and its subtree are not drop targets', () => {
    expect(draggedSubtree(rows, ['ios'])).toEqual(new Set(['ios', 'quit', 'pressure']));
    const d = draggedSubtree(rows, ['ios']);
    expect(listDropAt(rows, { gap: 5, hovered: 5, depth: 3, byHand: true, dragged: d, ids: new Set(d) })).toMatchObject({ targetId: 'sql', placement: 'inside' });
    // After the last row of a group: back out to the root heading's level.
    expect(at(8, -1)).toMatchObject({ targetId: 'home', placement: 'before', parentId: null });
    expect(at(8, 0)).toMatchObject({ targetId: 'evolu', placement: 'after', parentId: 'app' });
  });

  it('[TREE-06] with a non-manual sort the drop only means "child of" the hovered row', () => {
    expect(at(3, 0, false, 2)).toEqual({ targetId: 'sql', placement: 'inside', parentId: 'sql', line: { index: 3, depth: 2 }, siblings: 'sorted' });
    expect(at(1, 0, false, 0)).toMatchObject({ targetId: 'app', placement: 'inside' }); // onto a root heading
  });
});

describe('a drop and the "At a time" section ([VIEW-20], ADR 203)', () => {
  const timedRow = (id: string): ListRow => ({ kind: 'task', key: `${id}@times`, id, depth: 0, item: item(id, 0), hasChildren: false, expanded: true, timed: true });
  // the section, then the tree: "standup" drawn again under "evolu" (as context of a match below it)
  const withSection: ListRow[] = [{ kind: 'heading', key: 'h:times', title: 'At a time' }, timedRow('dentist'), timedRow('standup'), task('evolu', 0), task('standup', 1), task('sql', 2), task('call', 0)];
  const drop = (gap: number, hovered: number, depth: number, moving: readonly string[]) =>
    listDropAt(withSection, { gap, hovered, depth, byHand: true, dragged: draggedSubtree(withSection, [...moving]), ids: new Set(moving) });

  it('[TREE-06] [VIEW-20] a section task dragged, or a drop on a section row or on either side of one, only changes the parent, saying why', () => {
    expect(drop(4, 3, 0, ['dentist'])).toMatchObject({ targetId: 'evolu', placement: 'inside', parentId: 'evolu', siblings: 'by time' }); // dragged from the section
    expect(drop(2, 2, 0, ['call'])).toMatchObject({ targetId: 'standup', placement: 'inside', siblings: 'by time' }); // between two section rows
    expect(drop(3, 3, 0, ['call'])).toMatchObject({ targetId: 'evolu', placement: 'inside', siblings: 'by time' }); // just below the section
  });

  it('[TREE-06] review D1, D6 of a5218e7: below the section, siblings as before, beside a section task’s own tree row too, and a parent dragged with one in its subtree', () => {
    expect(drop(6, 6, 0, ['sql'])).toMatchObject({ targetId: 'call', placement: 'before', parentId: null, siblings: true });
    expect(drop(4, 4, 1, ['call'])).toMatchObject({ targetId: 'standup', placement: 'before', parentId: 'evolu', siblings: true }); // before its tree row
    expect(drop(6, 6, 0, ['evolu'])).toMatchObject({ targetId: 'call', placement: 'before', siblings: true }); // "standup" is in its subtree, not picked up
    expect(listDropAt(withSection, { gap: 3, hovered: 3, depth: 0, byHand: false, dragged: new Set(['call']), ids: new Set(['call']) })).toMatchObject({ siblings: 'sorted' });
  });
});

describe('a drop in a grouped list (ADR 212)', () => {
  // Grouped by priority: P1's rows, P2's, then "No value"; the headings carry the group's option ('' none), no task.
  const grouped: ListRow[] = [
    { kind: 'heading', key: 'h:o-p1', title: 'P1', group: 'o-p1' }, task('a', 0), task('b', 0),
    { kind: 'heading', key: 'h:o-p2', title: 'P2', group: 'o-p2' }, task('c', 0),
    { kind: 'heading', key: 'h:', title: 'No value', group: '' }, task('d', 0),
  ];
  const drop = (gap: number, byHand = true) => listDropAt(grouped, { gap, hovered: gap, depth: 0, byHand, dragged: draggedSubtree(grouped, ['a']), ids: new Set(['a']) });

  it('[TREE-06] [VIEW-18] carries the group its line is drawn in: among a group’s rows, at its end, under “No value”', () => {
    expect(drop(4)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // above C, under P2's heading
    expect(drop(7)).toMatchObject({ targetId: 'd', group: '' }); // the list's end: No value
    expect(drop(4, false)).toMatchObject({ placement: 'inside', targetId: 'c', group: 'o-p2' }); // sorted: only inside, its group
    expect(groupAbove(grouped, 0)).toBeUndefined(); // above every heading
  });

  it('[TREE-06] the owner, 2026-11-20: sorted by fields, a choice property’s heading takes a drop that only sets the value', () => {
    const onHeading = (hovered: number, headingDrops: boolean) => listDropAt(grouped, { gap: hovered, hovered, depth: 0, byHand: false, dragged: draggedSubtree(grouped, ['a']), ids: new Set(['a']), headingDrops });
    expect(onHeading(3, true)).toMatchObject({ group: 'o-p2', heading: { title: 'P2' } });
    expect(onHeading(5, true)).toMatchObject({ group: '', heading: { title: 'No value' } });
    expect(onHeading(3, false)).toBeNull(); // a date heading (no property): nothing to drop on, as before
    expect(listDropAt(grouped, { gap: 3, hovered: 3, depth: 0, byHand: true, dragged: draggedSubtree(grouped, ['a']), ids: new Set(['a']), headingDrops: true })).not.toHaveProperty('heading'); // by hand: the gap places it
  });

  it('[TREE-06] [VIEW-18] ADR 212 (a): an empty group’s heading takes a drop: by hand, to the top level after the top-level task above it; with none above, or sorted, the value alone', () => {
    // while dragging: P1 empty at the top, P2 with C (and its subtask E), P3 empty, then "No value" with D
    const dragging: ListRow[] = [
      { kind: 'heading', key: 'h:o-p1', title: 'P1', group: 'o-p1' },
      { kind: 'heading', key: 'h:o-p2', title: 'P2', group: 'o-p2' }, task('c', 0), task('e', 1),
      { kind: 'heading', key: 'h:o-p3', title: 'P3', group: 'o-p3' },
      { kind: 'heading', key: 'h:', title: 'No value', group: '' }, task('d', 0),
    ];
    const on = (hovered: number, byHand = true, depth = 0) => listDropAt(dragging, { gap: hovered, hovered, depth, byHand, dragged: draggedSubtree(dragging, ['d']), ids: new Set(['d']), headingDrops: true });
    expect(on(4)).toMatchObject({ targetId: 'c', placement: 'after', parentId: null, group: 'o-p3' }); // after C (E is deeper), at the top level
    expect(on(4)).not.toHaveProperty('heading');
    expect(on(4, true, 2)).toMatchObject({ targetId: 'c', placement: 'after', parentId: null, group: 'o-p3' }); // however far right: the top level
    expect(on(0)).toMatchObject({ group: 'o-p1', heading: { title: 'P1' } }); // nothing above: the value alone
    expect(on(4, false)).toMatchObject({ group: 'o-p3', heading: { title: 'P3' } }); // sorted by fields: the value alone, as any heading
    expect(on(1)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // a heading with rows: B-171's, the top of its group
  });

  it('[TREE-06] B-171: sorted by hand, a drop aimed at a choice property’s heading, either half, lands at the top of its own group, not at the end of the group above', () => {
    const aimed = (gap: number, hovered: number, headingDrops = true) => listDropAt(grouped, { gap, hovered, depth: 0, byHand: true, dragged: draggedSubtree(grouped, ['a']), ids: new Set(['a']), headingDrops });
    expect(aimed(3, 3)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // its top half: the gap above it
    expect(aimed(4, 3)).toMatchObject({ targetId: 'c', placement: 'before', group: 'o-p2' }); // its bottom half
    expect(aimed(5, 5)).toMatchObject({ targetId: 'd', placement: 'before', group: '' }); // "No value"'s
    expect(aimed(3, 2)).toMatchObject({ targetId: 'b', placement: 'after', group: 'o-p1' }); // aimed at the row above: the end of P1, as before
    expect(aimed(3, 3, false)).toMatchObject({ group: 'o-p1' }); // a date heading: unchanged (ADR 212: date groups take no value)
  });

  it('[TREE-06] a list whose headings are tasks’ (top-level task) or the “At a time” section carries no group', () => {
    expect(at(6, 2)).not.toHaveProperty('group');
    expect(groupAbove([{ kind: 'heading', key: 'h:times', title: 'At a time' }, task('x', 0)], 2)).toBeUndefined();
  });
});

