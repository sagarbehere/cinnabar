// Turns a view's outline into the rows the list renders: date-group headings and tasks,
// honouring collapsed subtrees.
import { groupBy, type GroupBy, type OutlineItem } from '@cinnabar/core';
import { isIsoDate, type Status } from '@cinnabar/filter';
import { formatDayDate, type Chip } from './format';

export type ListRow =
  | { kind: 'heading'; key: string; title: string; taskId?: string }
  | {
    kind: 'task'; key: string; id: string; depth: number; item: OutlineItem; hasChildren: boolean; expanded: boolean;
    /** [FILT-15] Flat mode: the parent's title, for the "↳" hint. */
    parentTitle?: string;
  };

/** What the list shows of a loaded task row. */
export interface RowData {
  title: string;
  status: Status;
  chips: readonly Chip[];
}

export interface RowOptions {
  groupBy: GroupBy;
  /** Tasks whose subtree is collapsed (local-only UI state). */
  collapsed: Pick<ReadonlySet<string>, 'has'>;
  titleOf: (id: string) => string;
  today: string;
}

/**
 * A row's key: the task id, or in a date group `<task id>@<group value>`, since a parent can
 * appear in several groups ([FILT-14]).
 */
const rowKey = (id: string, group?: string) => (group === undefined ? id : `${id}@${group}`);
/** [CMD-27] The entry row the list draws among the tasks while creating one. */
export type EntryRow = { kind: 'entry'; key: string; depth: number };
/**
 * [UI-29] ADR 183: the tasks of the rows in view, loaded or not: the store loads those without data and reloads only
 * these on a refresh, so a row in view whose data is cached must be named too.
 */
export const tasksInView = (rows: readonly (ListRow | EntryRow | undefined)[]): string[] => rows.flatMap((r) => (r?.kind === 'task' ? [r.id] : []));
/** [UI-90] R-307: whether task `id` is drawn in `rows` (a task's row, not an entry's): the one test, for the list as it is or was. */
export const taskShown = (rows: readonly (ListRow | EntryRow | undefined)[], id: string): boolean => rows.some((r) => r?.kind === 'task' && r.id === id);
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
  // Items come in group order, each group in tree order (core's displayOutline, [VIEW-18]); in context mode a group's parents come with it ([FILT-14]).
  const rows: ListRow[] = [];
  for (const [value, members] of groupBy(items, (item) => item.groupValue ?? '')) {
    const title = isIsoDate(value) ? formatDayDate(value, o.today) : value || 'No value';
    rows.push({ kind: 'heading', key: `h:${value}`, title });
    rows.push(...treeRows(members, o, false, value));
  }
  return rows;
}

/** Whether `el` is in the task list (`TaskList.vue`'s tree): a press there types ahead ([CMD-28]), a drag over it drops on a row (R-256). */
export const inTaskList = (el: Pick<Element, 'closest'> | null | undefined): boolean => el?.closest('[role=tree]') != null;

/**
 * [CMD-55] For each task of `ids`, itself if shown, else its nearest ancestor shown (absent when none is), from an
 * outline in its drawn order (an ancestor before its subtasks, at a lower depth). One walk of the outline, whatever the
 * number of ids (review F2 of fad185b: a scan per id was 10^8 steps with 10,000 selected).
 */
export function shownAncestors(outline: readonly { id: string; depth: number }[], shown: ReadonlySet<string>, ids: readonly string[]): Map<string, string> {
  const wanted = new Set(ids);
  const out = new Map<string, string>();
  const above: { depth: number; nearest: string | null }[] = []; // the open ancestors, each with the nearest shown at or above it
  for (const item of outline) {
    while (above.length && (above.at(-1) as { depth: number }).depth >= item.depth) above.pop();
    const nearest = shown.has(item.id) ? item.id : (above.at(-1)?.nearest ?? null);
    if (nearest && wanted.has(item.id)) out.set(item.id, nearest);
    above.push({ depth: item.depth, nearest });
  }
  return out;
}
