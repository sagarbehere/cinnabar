// Turns a view's outline into the rows the list renders: date-group headings and tasks,
// honouring collapsed subtrees.
import type { GroupBy, OutlineItem } from '@cinnabar/core';
import { isIsoDate } from '@cinnabar/filter';
import { formatDayDate } from './format';

export type ListRow =
  | { kind: 'heading'; key: string; title: string; taskId?: string }
  | {
    kind: 'task'; key: string; id: string; depth: number; item: OutlineItem; hasChildren: boolean; expanded: boolean;
    /** [FILT-15] Flat mode: the parent's title, for the "↳" hint. */
    parentTitle?: string;
  };

export interface RowOptions {
  groupBy: GroupBy;
  /** Tasks whose subtree is collapsed (local-only UI state). */
  collapsed: ReadonlySet<string>;
  titleOf(id: string): string;
  today: string;
}

/**
 * A row's key: the task id, or in a date group `<task id>@<group value>`, since a parent can
 * appear in several groups ([FILT-14]).
 */
export const rowKey = (id: string, group?: string) => (group === undefined ? id : `${id}@${group}`);
/** The task a row key stands for. */
export const taskOfKey = (key: string): string => key.split('@')[0] as string;
/** The DOM id of a row, for aria-activedescendant. */
export const domIdOfKey = (key: string) => {
  const [id, group] = key.split('@');
  return group === undefined ? `task-${id}` : `task-${id}-in-${group || 'none'}`;
};

/**
 * Group by top-level task (context mode): matching top-level tasks come first, then each branch
 * whose top-level task doesn't match, led by that task as a normal, dimmed row ([UI-43]).
 * Group by a date: a heading per the outline's group value (the only headings), each over its own rows.
 */
export function buildRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  if (o.groupBy?.by === 'field') return groupByDate(items, o);
  return treeRows(items, o, o.groupBy?.by === 'root');
}

/** Task rows for an outline, honouring collapsed subtrees. */
function treeRows(items: readonly OutlineItem[], o: RowOptions, byRoot: boolean, group?: string): ListRow[] {
  const withChildren = items.map((item, i) => ({ item, hasChildren: (items[i + 1]?.depth ?? -1) > item.depth }));
  const rows: ListRow[] = [];
  const headed: ListRow[] = [];
  let hideBelow: number | null = null;
  let inGroup = false;

  for (const { item, hasChildren } of withChildren) {
    if (hideBelow !== null && item.depth > hideBelow) continue;
    hideBelow = null;
    if (byRoot && item.depth === 0) inGroup = item.dimmed;
    const depth = item.depth;
    const target = inGroup ? headed : rows;
    const expanded = !o.collapsed.has(item.id);
    const parentId = item.breadcrumbIds?.at(-1);
    target.push({
      kind: 'task', key: rowKey(item.id, group), id: item.id, depth, item, hasChildren, expanded, ...(parentId ? { parentTitle: o.titleOf(parentId) } : {}),
    });
    if (hasChildren && !expanded) hideBelow = item.depth;
  }
  return [...rows, ...headed];
}

function groupByDate(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  // Items come in tree order; in context mode a group's parents come with it ([FILT-14]).
  const groups = new Map<string, OutlineItem[]>();
  for (const item of items) {
    const value = item.groupValue ?? '';
    groups.set(value, [...(groups.get(value) ?? []), item]);
  }
  const rows: ListRow[] = [];
  for (const [value, members] of [...groups].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const title = isIsoDate(value) ? formatDayDate(value, o.today) : value || 'No value';
    rows.push({ kind: 'heading', key: `h:${value}`, title });
    rows.push(...treeRows(members, o, false, value));
  }
  return rows;
}

/** What changes when rows leave the list: nothing, or the selection, the detail pane and the cursor. */
export type ListFollow = null | {
  selection: string[];
  closeDetail: boolean;
  /** `keep`, or the row the cursor moves to (null: none left), and whether it becomes the selection. */
  cursor: 'keep' | { to: string | null; select: boolean };
};

/**
 * [UI-48] Selected tasks that left the list leave the selection and close the detail pane; the
 * cursor moves to the row that took their place: its task's row in another group, else the next
 * row, else the previous. Tasks that weren't in the list (opened from the palette) are left alone.
 * `before` and `after` are the list's row keys.
 */
export function followRows(before: readonly string[], after: readonly string[], selection: readonly string[], cursor: string | null): ListFollow {
  const now = new Set(after);
  const tasksNow = new Set(after.map(taskOfKey));
  const hadRow = (id: string) => before.some((k) => taskOfKey(k) === id);
  const leaving = selection.filter((id) => !tasksNow.has(id) && hadRow(id));
  const cursorGone = cursor !== null && !now.has(cursor) && before.includes(cursor);
  if (!leaving.length && !cursorGone) return null;
  const kept = selection.filter((id) => !leaving.includes(id));
  const follow = (c: 'keep' | { to: string | null; select: boolean }) => ({ selection: kept, closeDetail: leaving.length > 0, cursor: c });
  // The cursor's task is still in the list, in another row (e.g. it moved to another date group).
  const same = cursorGone ? after.find((k) => taskOfKey(k) === taskOfKey(cursor)) : undefined;
  if (same) return follow({ to: same, select: false });
  if (!cursorGone && kept.length) return follow('keep');
  const from = cursorGone ? before.indexOf(cursor) : before.findIndex((k) => taskOfKey(k) === leaving[0]);
  const next = before.slice(from + 1).find((k) => now.has(k)) ?? before.slice(0, from).reverse().find((k) => now.has(k));
  return follow({ to: next ?? null, select: next !== undefined && !kept.length });
}
