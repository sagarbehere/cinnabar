// Where a dragged task lands in the list ([UI-18], [TREE-06]). Pure: the list gives the gap under
// the pointer and the depth the pointer asks for; this picks the target and placement.
import { drawnTimedAll, type DropPlacement } from '@cinnabar/core';
import { groupAbove, groupOfKey, headingAbove, isHeading, isTimed, type ListRow } from './rows';

/** [UI-18] Where the ghost sits from the pointer: right of it and above, so the pointer stays on the row under it. */
export const GHOST_OFFSET = { x: 12, y: -20 };
/** [UI-19] Where the callout over a sidebar view sits from that view's right edge and top. */
export const CALLOUT_OFFSET = { x: 16, y: -6 };

export interface ListDrop {
  targetId: string;
  placement: DropPlacement;
  /** The drop line: drawn above rows[index] (or after the last row) at this depth. */
  line: { index: number; depth: number };
  /** The task that becomes the parent (null: top level). */
  parentId: string | null;
  /** [TREE-06] [VIEW-20] Whether a drop here may land between siblings (else only the parent changes), and if not, why: the drag's hint says it. */
  siblings: true | 'sorted' | 'by time';
  /** [VIEW-18] ADR 212: the group the line is drawn in, its heading's value (a choice property's option, '' none); absent outside one. */
  group?: string;
  /**
   * [TREE-06] ADR 212 (the owner, 2026-11-20): dropped on a choice property's group heading in a view sorted by fields: only
   * the value changes (`group`, the heading's title `title`); `targetId` and the parent mean nothing then.
   */
  heading?: { title: string };
}

interface Slot {
  index: number;
  id: string | null;
  depth: number;
}

/** Task rows and headings as slots; a heading is a slot at the top level, standing for no task. */
function slots(rows: readonly ListRow[], excluded: ReadonlySet<string>): Slot[] {
  const out: Slot[] = [];
  let skipBelow: number | null = null;
  for (const [index, r] of rows.entries()) {
    if (isHeading(r)) {
      skipBelow = null;
      out.push({ index, id: null, depth: -1 });
      continue;
    }
    if (skipBelow !== null && r.depth > skipBelow) continue; // inside the dragged subtree
    skipBelow = null;
    if (excluded.has(r.id)) {
      skipBelow = r.depth;
      continue;
    }
    out.push({ index, id: r.id, depth: r.depth });
  }
  return out;
}

/**
 * [UI-18] [UI-54] ADR 212's amendment of 2026-11-23, decision 16: the one row lit as a drop's new parent: the nearest row
 * of that task above the drop line (the one under the pointer), not its copies in other groups.
 */
export function newParentKey(
  rows: readonly { kind: string; id?: string; key?: string }[],
  parentId: string | null,
  lineIndex: number,
): string | null {
  if (parentId === null) return null;
  for (let i = Math.min(lineIndex, rows.length) - 1; i >= 0; i -= 1) {
    const r = rows[i];
    if (r?.kind === 'task' && r.id === parentId) return r.key ?? null;
  }
  return null;
}

/** The dragged tasks plus everything shown under them. */
export function draggedSubtree(rows: readonly ListRow[], ids: readonly string[]): Set<string> {
  const dragged = new Set(ids); // P1 of the iPhone check: a set, never a scan of the dragged for each row
  const out = new Set<string>();
  let within: number | null = null;
  for (const r of rows) {
    if (r.kind !== 'task') continue;
    if (within !== null && r.depth > within) out.add(r.id);
    else within = null;
    if (dragged.has(r.id)) {
      out.add(r.id);
      within = r.depth;
    }
  }
  return out;
}

function parentOf(list: Slot[], at: number): string | null {
  const s = list[at];
  if (!s) return null;
  for (let i = at - 1; i >= 0; i--) {
    const p = list[i] as Slot;
    if (p.depth < s.depth) return p.id;
  }
  return null;
}

/**
 * [TREE-06] [VIEW-20] Whether a drop here may land between siblings: the view orders them by hand ('sorted' when not), and no
 * task of the "At a set time" section is dragged (`ids`, the tasks picked up), nor drawn under the pointer or on either side of the
 * gap ('by time': only the parent changes). The one rule: core's write follows the placement this gives (`dropTasks`).
 */
function siblingsHere(
  rows: readonly ListRow[],
  o: { gap: number; hovered: number; byHand: boolean; ids: ReadonlySet<string> },
): ListDrop['siblings'] {
  if (!o.byHand) return 'sorted';
  const near = [rows[o.hovered], rows[o.gap], rows[o.gap - 1]].some(isTimed);
  if (near) return 'by time';
  const inSection = drawnTimedAll(rows); // R-398: core's one answer to "drawn in the section"
  return [...o.ids].some((id) => inSection.has(id)) ? 'by time' : true;
}

/**
 * [UI-18] A manual-sort drop into the gap above `rows[gap]`, as deep as the pointer asks within
 * what the neighbours allow. [TREE-06] With any other sort, only "child of the row under the
 * pointer" (`hovered`) is possible.
 */
export function listDropAt(
  rows: readonly ListRow[],
  o: {
    gap: number;
    hovered: number;
    depth: number;
    byHand: boolean;
    dragged: ReadonlySet<string>;
    ids: ReadonlySet<string>;
    /** a view grouped by a choice property or a date (ADR 266) */ headingDrops?: boolean;
  },
): ListDrop | null {
  // [TREE-06] ADR 212: sorted by fields, a group's heading takes a drop that only sets the value (the sort places the task);
  // point 13 (B-176): so does another group's row, where the drop would nest the task under it
  const heading = o.headingDrops
    ? (groupHeadingAt(rows, o.hovered) ?? (o.byHand ? undefined : otherGroupAt(rows, o.hovered, o.ids)))
    : undefined;
  if (heading && !o.byHand) {
    // the line under the group's heading: it places nothing (review F3 of d32a9c0)
    return {
      targetId: '',
      placement: 'inside',
      parentId: null,
      line: { index: heading.index + 1, depth: 0 },
      siblings: 'sorted',
      group: heading.group,
      heading: { title: heading.title },
    };
  }
  if (heading && isEmptyGroup(rows, o.hovered)) return emptyGroupDrop(rows, o, heading);
  // B-171: sorted by hand, aimed at a choice property's heading (either half), the drop lands at the top of that heading's group
  const drop = dropAt(rows, heading ? { ...o, gap: o.hovered + 1 } : o);
  const group = drop ? groupAbove(rows, drop.line.index) : undefined;
  return drop && group !== undefined ? { ...drop, group } : drop;
}

/** [VIEW-18] ADR 212 (a): a group heading drawn with no rows under it (while dragging): the next row is another heading, or none. */
const isEmptyGroup = (rows: readonly ListRow[], index: number): boolean =>
  rows[index + 1] === undefined || isHeading(rows[index + 1]);

/**
 * [TREE-06] ADR 212 (a): a drop on an empty group's heading, sorted by hand: a top-level task placed after the top-level task
 * drawn above the heading, taking the heading's value; with none above, the value alone, as sorted by fields.
 */
function emptyGroupDrop(
  rows: readonly ListRow[],
  o: Parameters<typeof dropAt>[1],
  heading: { group: string; title: string },
): ListDrop {
  const beside = dropAt(rows, { ...o, gap: o.hovered, depth: 0 });
  const line = { index: o.hovered + 1, depth: 0 };
  if (beside && beside.parentId === null) return { ...beside, line, group: heading.group };
  return {
    targetId: '',
    placement: 'inside',
    parentId: null,
    line,
    siblings: 'sorted',
    group: heading.group,
    heading: { title: heading.title },
  };
}

/**
 * [TREE-06] ADR 212 point 13, ADR 266 decision 2: the group of the task row at `index`, with its heading's title, when not
 * every dragged task (`ids`) is drawn in that group; none for a row of a group they are all in, the "At a set time"
 * section's, or no group.
 */
function otherGroupAt(
  rows: readonly ListRow[],
  index: number,
  ids: ReadonlySet<string>,
): { group: string; title: string; index: number } | undefined {
  const r = rows[index];
  if (r?.kind !== 'task') return undefined;
  const group = groupOfKey(r.key);
  if (group === undefined) return undefined;
  // ADR 266 decision 2: the group is theirs only when every dragged task drawn in the list is drawn in it; else the drop
  // moves them into it. One not drawn (a selected subtask under a collapsed parent) is in no group, so it decides nothing.
  const drawn = new Set<string>();
  const inGroup = new Set<string>();
  for (const x of rows) {
    if (x.kind !== 'task' || !ids.has(x.id)) continue;
    drawn.add(x.id);
    if (groupOfKey(x.key) === group) inGroup.add(x.id);
  }
  if ([...drawn].every((id) => inGroup.has(id))) return undefined;
  const above = headingAbove(rows, index);
  return above && { group: above.row.group, title: above.row.title, index: above.index };
}

/** [VIEW-18] The group heading drawn at `index` (a date's or a choice property's, not the "At a set time" section's), if one is. */
function groupHeadingAt(
  rows: readonly ListRow[],
  index: number,
): { group: string; title: string; index: number } | undefined {
  const r = rows[index];
  return r?.kind === 'group' ? { group: r.group, title: r.title, index } : undefined;
}

function dropAt(
  rows: readonly ListRow[],
  o: {
    gap: number;
    hovered: number;
    depth: number;
    byHand: boolean;
    dragged: ReadonlySet<string>;
    ids: ReadonlySet<string>;
  },
): ListDrop | null {
  const list = slots(rows, o.dragged);
  const siblings = siblingsHere(rows, o);
  if (siblings !== true) {
    const at = list.findIndex((s) => s.index === o.hovered);
    const target = list[at];
    if (!target?.id) return null;
    const next = list[at + 1];
    return {
      targetId: target.id,
      placement: 'inside',
      parentId: target.id,
      line: { index: next?.index ?? rows.length, depth: target.depth + 1 },
      siblings,
    };
  }
  const belowAt = list.findIndex((s) => s.index >= o.gap);
  const aboveAt = belowAt === -1 ? list.length - 1 : belowAt - 1;
  const above = list[aboveAt];
  const below = belowAt === -1 ? undefined : list[belowAt];
  const floor = Math.min(0, ...list.map((s) => s.depth));
  const max = above ? above.depth + 1 : (below?.depth ?? 0);
  const min = below ? below.depth : floor;
  const depth = Math.max(min, Math.min(max, o.depth));
  const line = { index: below?.index ?? rows.length, depth };

  if (below?.id && depth === below.depth)
    return { targetId: below.id, placement: 'before', parentId: parentOf(list, belowAt), line, siblings };
  if (above?.id && depth === above.depth + 1)
    return { targetId: above.id, placement: 'inside', parentId: above.id, line, siblings };
  return afterSibling(rows, list, aboveAt, line);
}

/** [UI-18] A drop after the nearest task above the gap at the line's depth, in its parent; none past a shallower row or a section row. */
function afterSibling(
  rows: readonly ListRow[],
  list: Slot[],
  aboveAt: number,
  line: ListDrop['line'],
): ListDrop | null {
  for (let i = aboveAt; i >= 0; i--) {
    const s = list[i] as Slot;
    if (isTimed(rows[s.index])) return null; // [VIEW-20] a sibling drawn by its time has no place to land after
    if (s.depth === line.depth)
      return s.id ? { targetId: s.id, placement: 'after', parentId: parentOf(list, i), line, siblings: true } : null;
    if (s.depth < line.depth) break;
  }
  return null;
}
