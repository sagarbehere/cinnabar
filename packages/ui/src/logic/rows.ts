// Turns a view's outline into the rows the list renders: group headings, tasks and
// "Show N completed" rows, honouring collapsed subtrees.
import type { OutlineItem } from '@cmtodo/core';
import { formatDayDate } from './format';

export type ListRow =
  | { kind: 'heading'; key: string; title: string; taskId?: string }
  | { kind: 'task'; key: string; id: string; depth: number; item: OutlineItem; hasChildren: boolean; expanded: boolean }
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
 * Group by root (context mode): each non-matching top-level ancestor becomes a heading and its
 * descendants move up a level; matching top-level tasks come first, without a heading.
 * Group by a field: flat matches under a heading per value.
 */
export function buildRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  if (o.groupBy?.by === 'field') return groupByField(items, o.groupBy.field, o);

  const withChildren = items.map((item, i) => ({ item, hasChildren: (items[i + 1]?.depth ?? -1) > item.depth && items[i + 1]?.kind === 'task' }));
  const rows: ListRow[] = [];
  const headed: ListRow[] = [];
  let hideBelow: number | null = null;
  let inHeading: string | null = null;
  const byRoot = o.groupBy?.by === 'root';

  for (const { item, hasChildren } of withChildren) {
    if (hideBelow !== null && item.depth > hideBelow) continue;
    hideBelow = null;
    if (byRoot && item.depth === 0) inHeading = null;
    if (byRoot && item.depth === 0 && item.kind === 'task' && item.dimmed) {
      inHeading = item.id;
      headed.push({ kind: 'heading', key: `h:${item.id}`, title: o.titleOf(item.id), taskId: item.id });
      continue;
    }
    const depth = inHeading ? item.depth - 1 : item.depth;
    const target = inHeading ? headed : rows;
    if (item.kind === 'completed-toggle') {
      target.push({ kind: 'completed-toggle', key: `c:${item.id}`, parentId: item.id, depth, count: item.count ?? 0, expanded: item.expanded ?? false });
      continue;
    }
    const expanded = !o.collapsed.has(item.id);
    target.push({ kind: 'task', key: item.id, id: item.id, depth, item, hasChildren, expanded });
    if (hasChildren && !expanded) hideBelow = item.depth;
  }
  return [...rows, ...headed];
}

function groupByField(items: readonly OutlineItem[], field: string, o: RowOptions): ListRow[] {
  const groups = new Map<string, OutlineItem[]>();
  for (const item of items) {
    if (item.kind !== 'task' || !item.matched) continue;
    const value = o.fieldOf?.(item.id, field) ?? '';
    groups.set(value, [...(groups.get(value) ?? []), item]);
  }
  const rows: ListRow[] = [];
  for (const [value, members] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const title = /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDayDate(value, o.today) : value || 'No value';
    rows.push({ kind: 'heading', key: `h:${value}`, title });
    for (const item of members) rows.push({ kind: 'task', key: item.id, id: item.id, depth: 0, item, hasChildren: false, expanded: true });
  }
  return rows;
}
