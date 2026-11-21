// Turns a view's outline into the rows the list renders: date-group headings and tasks,
// honouring collapsed subtrees.
import { groupBy, groupingOf, groupPropertyOf, type GroupBy, type GroupSchema, type OutlineItem } from '@cinnabar/core';
import type { Status } from '@cinnabar/filter';
import { formatGroupDate, openChipLabel, type Chip } from './format';

export type ListRow =
  | {
    kind: 'heading'; key: string; title: string; taskId?: string;
    /** [VIEW-18] A group's value as core groups it: a date's day, or a choice property's option id ('': no value). */
    group?: string;
    /** [UI-43] ADR 212's amendment (b): a group's heading: how many of its tasks match (no dimmed parent, no task leaving), and whether it is folded. */
    count?: number;
    folded?: boolean;
  }
  | {
    kind: 'task'; key: string; id: string; depth: number; item: OutlineItem; hasChildren: boolean; expanded: boolean;
    /** [FILT-15] Flat mode: the parent's title, for the "↳" hint. */
    parentTitle?: string;
    /** [VIEW-20] In the "At a time" section: its time decides its place (core's `DrawnRow`). */
    timed?: true;
  };

/** What the list shows of a loaded task row. */
export interface RowData {
  title: string;
  status: Status;
  chips: readonly Chip[];
}

export interface RowOptions {
  groupBy: GroupBy;
  /** [VIEW-18] ADR 212: grouped by a choice property, its options (each group's heading is its option's label). */
  groupOptions?: readonly { id: string; label: string }[];
  /**
   * [CMD-29] [VIEW-18] Groups whose heading is drawn though they hold no row (the entry row's, B-169), placed among the
   * others by `order` (core's `groupOrderOf`).
   */
  emptyGroups?: { values: readonly string[]; order: (a: string, b: string) => number };
  /** [CMD-55] ADR 212's amendment (b): whether a group is folded in the open view (core's `isGroupFolded`): its rows aren't drawn. */
  groupFolded?: (value: string) => boolean;
  /** Tasks whose subtree is collapsed (local-only UI state). */
  collapsed: Pick<ReadonlySet<string>, 'has'>;
  titleOf: (id: string) => string;
  today: string;
}

/** [VIEW-18] ADR 212: how a view's rows are grouped, and a choice property's options, whose labels head its groups. */
export function groupRowsOf(view: { group_by: unknown } | undefined, schema: GroupSchema | undefined): Pick<RowOptions, 'groupBy' | 'groupOptions'> {
  if (!view || !schema) return { groupBy: null };
  const p = groupPropertyOf(view, schema);
  return { groupBy: groupingOf(view, schema), ...(p ? { groupOptions: p.options ?? [] } : {}) };
}

/**
 * [UI-10] ADR 212's amendment, point 9 (A5): a row drawn in a group with fewer open tasks below it there than the view
 * draws (core's `shownInGroup`): its open-subtasks chip keeps its number, its label adding "· 1 in this group".
 */
export function chipsInGroup(chips: readonly Chip[], shownInGroup: number | undefined): readonly Chip[] {
  if (shownInGroup === undefined) return chips;
  return chips.map((c) => (c.counts ? { ...c, label: openChipLabel({ ...c.counts, inGroup: shownInGroup }) } : c));
}

/**
 * A row's key: the task id, or in a date group `<task id>@<group value>`, since a parent can
 * appear in several groups ([FILT-14]).
 */
export const rowKey = (id: string, group?: string) => (group === undefined ? id : `${id}@${group}`);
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
/** [VIEW-18] The group a row key's row is drawn in (`<task id>@<group>`); none in an ungrouped list, or for a row of the "At a time" section, which is no group. */
export const groupOfKey = (key: string): string | undefined => {
  const part = keyPart(key);
  return part === TIME_SECTION_KEY ? undefined : part;
};
/** What follows a row key's `@`: a group, or the "At a time" section's `times`. */
const keyPart = (key: string): string | undefined => (key.includes('@') ? key.slice(key.indexOf('@') + 1) : undefined);
/** The DOM id of a row, for aria-activedescendant. */
export const domIdOfKey = (key: string) => {
  const part = keyPart(key); // the section's `times` too: its row is another element than the tree's (not `groupOfKey`)
  return part === undefined ? `task-${taskOfKey(key)}` : `task-${taskOfKey(key)}-in-${part || 'none'}`;
};

/**
 * Group by top-level task (context mode): matching top-level tasks come first, then each branch
 * whose top-level task doesn't match, led by that task as a normal, dimmed row ([UI-43]).
 * Group by a date or a choice property: a heading per the outline's group value (the only headings), each over its own rows.
 */
export function buildRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  const section = items.filter((i) => i.timed);
  const rest = section.length ? items.filter((i) => !i.timed) : items;
  const below = o.groupBy?.by === 'field' ? groupedRows(rest, o) : treeRows(rest, o, o.groupBy?.by === 'root');
  return section.length ? [...timeSectionRows(section, o), ...below] : below;
}

/** [VIEW-20] The heading the "At a time" section is drawn under. */
const TIME_SECTION_TITLE = 'At a time';

/** [VIEW-20] The "At a time" section: its heading, then each task flat with its parent's "↳" hint, keyed apart from its other rows. */
function timeSectionRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  return [
    { kind: 'heading', key: 'h:times', title: TIME_SECTION_TITLE },
    ...items.map((item): ListRow => {
      const parentId = item.breadcrumbIds?.at(-1);
      return { kind: 'task', key: rowKey(item.id, TIME_SECTION_KEY), id: item.id, depth: 0, item, hasChildren: false, expanded: true, timed: true, ...(parentId ? { parentTitle: o.titleOf(parentId) } : {}) };
    }),
  ];
}
/** [VIEW-20] The group part of a section row's key (`<task id>@times`): not a date, so never a date group's. */
const TIME_SECTION_KEY = 'times';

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

/**
 * [UI-30] ADR 212's amendment (b) point 6: a group's heading (a date's or a choice property's) is a heading one level
 * under the view's title (its `h1`), so a screen reader's list of headings jumps between groups; a task's heading and the
 * "At a time" section's are presentation, as before.
 */
export const headingRole = (r: Extract<ListRow, { kind: 'heading' }>): { role: 'heading'; 'aria-level': 2 } | { role: 'presentation' } =>
  (r.group !== undefined && r.taskId === undefined ? { role: 'heading', 'aria-level': 2 } : { role: 'presentation' });

/** [VIEW-18] A group's heading: a choice property's option's label (ADR 212: drawn as a date's, the owner, 2026-11-20), a date's day, or "No value". */
function groupHeading(value: string, o: RowOptions): string {
  if (value === '') return 'No value'; // core reads an option that's gone as none (R-502: `isKnownOption`), so no other value lands here
  const option = o.groupOptions?.find((x) => x.id === value);
  return option ? option.label : formatGroupDate(value, o.today);
}

function groupedRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  // Items come in group order, each group in tree order (core's displayOutline, [VIEW-18]); in context mode a group's parents come with it ([FILT-14]).
  const rows: ListRow[] = [];
  const groups = groupBy(items, (item) => item.groupValue ?? '');
  const heading = (value: string, members: readonly OutlineItem[] = []): ListRow => ({
    kind: 'heading', key: `h:${value}`, title: groupHeading(value, o), group: value, count: members.filter((m) => m.matched).length, folded: o.groupFolded?.(value) ?? false,
  });
  const { values = [], order = () => 0 } = o.emptyGroups ?? {};
  const empty = values.filter((v) => !groups.has(v)).sort(order);
  /** The empty groups that come before `value` (all that are left, at the end: null). */
  const emptyBefore = (value: string | null) => {
    for (let next = empty[0]; next !== undefined && (value === null || order(next, value) < 0); next = empty[0]) rows.push(heading(empty.shift() as string));
  };
  for (const [value, members] of groups) {
    emptyBefore(value);
    const head = heading(value, members);
    rows.push(head, ...(head.kind === 'heading' && head.folded ? [] : treeRows(members, o, false, value)));
  }
  emptyBefore(null);
  return rows;
}

/**
 * [VIEW-18] ADR 212: the group of something drawn above `rows[index]` (a drop line, the entry row): the nearest heading
 * above it says; none outside a group, or under the "At a time" section's heading.
 */
export function groupAbove(rows: readonly ListRow[], index: number): string | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const r = rows[i];
    if (r?.kind === 'heading') return r.taskId === undefined ? r.group : undefined;
  }
  return undefined;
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
