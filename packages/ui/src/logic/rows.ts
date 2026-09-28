// Turns a view's outline into the rows the list renders: date-group headings, tasks and
// "Show N completed" rows, honouring collapsed subtrees.
import type { OutlineItem } from '@cmtodo/core';
import { formatDayDate } from './format';

export type ListRow =
  | { kind: 'heading'; key: string; title: string; taskId?: string }
  | {
    kind: 'task'; key: string; id: string; depth: number; item: OutlineItem; hasChildren: boolean; expanded: boolean;
    /** [FILT-15] Flat mode: the parent's title, for the "↳" hint. */
    parentTitle?: string;
  }
  | { kind: 'completed-toggle'; key: string; parentId: string; depth: number; count: number; expanded: boolean };

export interface RowOptions {
  groupBy: { by: 'root' } | { by: 'field'; field: string } | null;
  /** Tasks whose subtree is collapsed (local-only UI state). */
  collapsed: ReadonlySet<string>;
  titleOf(id: string): string;
  /** The value of the grouping field for a task (e.g. its do date). */
  fieldOf?(id: string, field: string): string | null | undefined;
  today: string;
}

/**
 * A row's key: the task id, or in a date group `<task id>@<group value>`, since a parent can
 * appear in several groups ([FILT-14]). "Show N completed" rows are `c:<parent id>`.
 */
export const rowKey = (id: string, group?: string) => (group === undefined ? id : `${id}@${group}`);
/** The task a row key stands for (null for a "Show N completed" row). */
export const taskOfKey = (key: string): string | null => (key.startsWith('c:') ? null : key.split('@')[0] as string);
/** The DOM id of a row, for aria-activedescendant. */
export const domIdOfKey = (key: string) => {
  if (key.startsWith('c:')) return `completed-${key.slice(2)}`;
  const [id, group] = key.split('@');
  return group === undefined ? `task-${id}` : `task-${id}-in-${group || 'none'}`;
};

/**
 * Group by top-level task (context mode): matching top-level tasks come first, then each branch
 * whose top-level task doesn't match, led by that task as a normal, dimmed row ([UI-43]).
 * Group by a field: a heading per value (the only headings), each over its own rows.
 */
export function buildRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  if (o.groupBy?.by === 'field') return groupByField(items, o.groupBy.field, o);
  return treeRows(items, o, o.groupBy?.by === 'root');
}

/** Task and "Show N completed" rows for an outline, honouring collapsed subtrees. */
function treeRows(items: readonly OutlineItem[], o: RowOptions, byRoot: boolean, group?: string): ListRow[] {
  const withChildren = items.map((item, i) => ({ item, hasChildren: (items[i + 1]?.depth ?? -1) > item.depth && items[i + 1]?.kind === 'task' }));
  const rows: ListRow[] = [];
  const headed: ListRow[] = [];
  let hideBelow: number | null = null;
  let inGroup = false;

  for (const { item, hasChildren } of withChildren) {
    if (hideBelow !== null && item.depth > hideBelow) continue;
    hideBelow = null;
    if (byRoot && item.depth === 0) inGroup = item.kind === 'task' && item.dimmed;
    const depth = item.depth;
    const target = inGroup ? headed : rows;
    if (item.kind === 'completed-toggle') {
      target.push({ kind: 'completed-toggle', key: `c:${item.id}`, parentId: item.id, depth, count: item.count ?? 0, expanded: item.expanded ?? false });
      continue;
    }
    const expanded = !o.collapsed.has(item.id);
    const parentId = item.breadcrumbIds?.at(-1);
    target.push({
      kind: 'task', key: rowKey(item.id, group), id: item.id, depth, item, hasChildren, expanded, ...(parentId ? { parentTitle: o.titleOf(parentId) } : {}),
    });
    if (hasChildren && !expanded) hideBelow = item.depth;
  }
  return [...rows, ...headed];
}

function groupByField(items: readonly OutlineItem[], field: string, o: RowOptions): ListRow[] {
  // Items come in tree order; in context mode a group's parents come with it ([FILT-14]).
  const groups = new Map<string, OutlineItem[]>();
  for (const item of items) {
    const value = item.groupValue ?? o.fieldOf?.(item.id, field) ?? '';
    groups.set(value, [...(groups.get(value) ?? []), item]);
  }
  const rows: ListRow[] = [];
  for (const [value, members] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const title = /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDayDate(value, o.today) : value || 'No value';
    rows.push({ kind: 'heading', key: `h:${value}`, title });
    rows.push(...treeRows(members, o, false, value));
  }
  return rows;
}
