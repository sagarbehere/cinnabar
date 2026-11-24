// Turns a view's outline into the rows the list renders: date-group headings and tasks,
// honouring collapsed subtrees.
import { groupBy, groupingOf, groupPropertyOf, type GroupBy, type GroupSchema, type OutlineItem } from '@cinnabar/core';
import type { Status } from '@cinnabar/filter';
import { formatGroupDate, openChipLabel, type Chip } from './format';

export type ListRow =
  | {
      /** [VIEW-18] A date's or a choice property's group heading (R-503: which heading is the type's, not a field's). */
      kind: 'group';
      key: string;
      title: string;
      /** A group's value as core groups it: a date's day, or a choice property's option id ('': no value). */
      group: string;
      /** [UI-43] ADR 212's amendment (b): how many of its tasks match (no dimmed parent, no task leaving), and whether it is folded. */
      count: number;
      folded: boolean;
    }
  /** [VIEW-20] The "At a set time" section's heading, or the rest's below it ("Any time"): no group. */
  | { kind: 'section'; key: string; title: string }
  | {
      kind: 'task';
      key: string;
      id: string;
      /** [CMD-55] The key its fold is kept by (`foldKeyOf`). */
      fold: string;
      depth: number;
      item: OutlineItem;
      hasChildren: boolean;
      expanded: boolean;
      /** [FILT-15] Flat mode: the parent's title, for the "↳" hint. */
      parentTitle?: string;
      /** [VIEW-20] In the "At a set time" section: its time decides its place (core's `DrawnRow`). */
      timed?: true;
    };

/** A heading row of either kind: a group's, or the "At a set time" section's or the rest's below it. */
export type HeadingRow = Extract<ListRow, { kind: 'group' | 'section' }>;
/** Whether a drawn row is a heading of either kind (an entry row or a task's isn't). */
export const isHeading = (r: { kind: string } | undefined): r is HeadingRow =>
  r?.kind === 'group' || r?.kind === 'section';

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
  /** [UI-43] Each group's count, as core counts it (`Outline.groupCounts`, R-504: no task leaving); a group not in it holds none. */
  groupCounts?: Readonly<Record<string, number>>;
  /** [CMD-55] ADR 212's amendment (b): whether a group is folded in the open view (core's `isGroupFolded`): its rows aren't drawn. */
  groupFolded?: (value: string) => boolean;
  /** Rows whose subtree is collapsed, by fold key (`foldKeyOf`; local-only UI state). */
  collapsed: Pick<ReadonlySet<string>, 'has'>;
  titleOf: (id: string) => string;
  today: string;
}

/** [VIEW-18] ADR 212: how a view's rows are grouped, and a choice property's options, whose labels head its groups. */
export function groupRowsOf(
  view: { group_by: unknown } | undefined,
  schema: GroupSchema | undefined,
): Pick<RowOptions, 'groupBy' | 'groupOptions'> {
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

/**
 * [CMD-55] ADR 212's amendment of 2026-11-23, decision 15: the key a row's fold is kept by. A dimmed copy drawn for context
 * in a group (a parent above its matching subtasks there): its id and group, so each copy folds alone. A task's own row:
 * its id, wherever it is drawn, so its fold follows it to another group, and folds kept before read as they did.
 */
export const foldKeyOf = (item: Pick<OutlineItem, 'id' | 'dimmed'>, group?: string): string =>
  item.dimmed ? rowKey(item.id, group) : item.id;
/** [CMD-27] The entry row the list draws among the tasks while creating one. */
export type EntryRow = { kind: 'entry'; key: string; depth: number };
/**
 * The rows as drawn: the list's rows plus the entry row while creating tasks ([CMD-27]), after its anchor's row (none:
 * first; an anchor no longer drawn: last), but on the phone, where the entry is a sheet ([UI-25]).
 */
export function withEntryRow(
  rows: readonly ListRow[],
  entry: { anchorKey: string | null; depth: number } | null | undefined,
  phone: boolean,
): (ListRow | EntryRow)[] {
  const shown: (ListRow | EntryRow)[] = [...rows];
  if (!entry || phone) return shown;
  const found = entry.anchorKey === null ? 0 : rows.findIndex((r) => r.key === entry.anchorKey) + 1;
  let at = found > 0 ? found : entry.anchorKey === null ? 0 : shown.length;
  // [VIEW-20] Right after the section's last row, at the top level, the entry makes a task of the rest: it is drawn under the
  // rest's heading, which shows for it while the rest has no row yet, so it never reads as part of the section.
  if (entry.depth === 0 && isTimed(shown[at - 1]) && !isTimed(shown[at])) {
    if (shown[at]?.key !== REST_HEADING.key) shown.splice(at, 0, REST_HEADING);
    at++;
  }
  shown.splice(at, 0, { kind: 'entry', key: '__entry', depth: entry.depth });
  return shown;
}
/** [VIEW-20] Whether a drawn row is a task of the "At a set time" section: drawn by its time, not its place. */
export const isTimed = (r: ListRow | EntryRow | undefined): boolean => r?.kind === 'task' && r.timed === true;
/**
 * [UI-29] ADR 183: the tasks of the rows in view, loaded or not: the store loads those without data and reloads only
 * these on a refresh, so a row in view whose data is cached must be named too.
 */
export const tasksInView = (rows: readonly (ListRow | EntryRow | undefined)[]): string[] =>
  rows.flatMap((r) => (r?.kind === 'task' ? [r.id] : []));
/** [UI-90] R-307: whether task `id` is drawn in `rows` (a task's row, not an entry's): the one test, for the list as it is or was. */
export const taskShown = (rows: readonly (ListRow | EntryRow | undefined)[], id: string): boolean =>
  rows.some((r) => r?.kind === 'task' && r.id === id);
/**
 * [VIEW-20] R-503: a row of the "At a set time" section is keyed `~<task id>`, a form no group's key has (`<id>@<group>`, whatever
 * text an imported option id holds), and no id core makes starts with `~` (base64url).
 */
const SECTION_KEY_MARK = '~';
const sectionKey = (id: string) => `${SECTION_KEY_MARK}${id}`;
const inSection = (key: string) => key.startsWith(SECTION_KEY_MARK);
/** The task a row key stands for. */
export const taskOfKey = (key: string): string =>
  inSection(key) ? key.slice(SECTION_KEY_MARK.length) : (key.split('@')[0] as string);
/** [VIEW-18] The group a row key's row is drawn in (`<task id>@<group>`); none in an ungrouped list, or for a row of the "At a set time" section, which is no group. */
export const groupOfKey = (key: string): string | undefined =>
  !inSection(key) && key.includes('@') ? key.slice(key.indexOf('@') + 1) : undefined;
/** The DOM id of a row, for aria-activedescendant: a task's drawn in a group, or in the section, is another element than its tree row. */
export const domIdOfKey = (key: string) => {
  if (inSection(key)) return `task-${taskOfKey(key)}-at-a-time`;
  const group = groupOfKey(key);
  return group === undefined ? `task-${taskOfKey(key)}` : `task-${taskOfKey(key)}-in-${group || 'none'}`;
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
  if (!section.length) return below;
  return [...timeSectionRows(section, o), ...(below.length ? [REST_HEADING, ...below] : [])];
}

/** [VIEW-20] The heading the "At a set time" section is drawn under. */
const TIME_SECTION_TITLE = 'At a set time';

/** [VIEW-20] The heading of the rest of the view below the section, so it doesn't read as part of it. */
const REST_TITLE = 'Any time';
/** `~rest`: apart from the section's heading and from every row. */
const REST_HEADING: ListRow = { kind: 'section', key: sectionKey('rest'), title: REST_TITLE };

/** [VIEW-20] The "At a set time" section: its heading, then each task flat with its parent's "↳" hint, keyed apart from its other rows. */
function timeSectionRows(items: readonly OutlineItem[], o: RowOptions): ListRow[] {
  return [
    { kind: 'section', key: sectionKey('heading'), title: TIME_SECTION_TITLE }, // `~heading`: no group heading's `h:<value>`
    ...items.map((item): ListRow => {
      const parentId = item.breadcrumbIds?.at(-1);
      return {
        kind: 'task',
        key: sectionKey(item.id),
        id: item.id,
        fold: item.id, // drawn flat, never folded here: its task's own key
        depth: 0,
        item,
        hasChildren: false,
        expanded: true,
        timed: true,
        ...(parentId ? { parentTitle: o.titleOf(parentId) } : {}),
      };
    }),
  ];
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
    const key = rowKey(item.id, group);
    const fold = foldKeyOf(item, group);
    const expanded = !o.collapsed.has(fold);
    const parentId = item.breadcrumbIds?.at(-1);
    target.push({
      kind: 'task',
      key,
      id: item.id,
      fold,
      depth,
      item,
      hasChildren,
      expanded,
      ...(parentId ? { parentTitle: o.titleOf(parentId) } : {}),
    });
    if (hasChildren && !expanded) hideBelow = item.depth;
  }
  return [...rows, ...headed];
}

/**
 * [UI-30] ADR 212's amendment (b) point 6: a group's heading (a date's or a choice property's) is a heading one level
 * under the view's title (its `h1`), so a screen reader's list of headings jumps between groups; the "At a set time" section's,
 * and the rest's below it, are presentation, as before.
 */
export const headingRole = (r: HeadingRow): { role: 'heading'; 'aria-level': 2 } | { role: 'presentation' } =>
  r.kind === 'group' ? { role: 'heading', 'aria-level': 2 } : { role: 'presentation' };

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
  const heading = (value: string): Extract<ListRow, { kind: 'group' }> => ({
    kind: 'group',
    key: `h:${value}`,
    title: groupHeading(value, o),
    group: value,
    count: o.groupCounts?.[value] ?? 0,
    folded: o.groupFolded?.(value) ?? false,
  });
  const { values = [], order = () => 0 } = o.emptyGroups ?? {};
  const empty = values.filter((v) => !groups.has(v)).sort(order);
  /** The empty groups that come before `value` (all that are left, at the end: null). */
  const emptyBefore = (value: string | null) => {
    for (let next = empty[0]; next !== undefined && (value === null || order(next, value) < 0); next = empty[0])
      rows.push(heading(empty.shift() as string));
  };
  for (const [value, members] of groups) {
    emptyBefore(value);
    const head = heading(value);
    rows.push(head, ...(head.folded ? [] : treeRows(members, o, false, value)));
  }
  emptyBefore(null);
  return rows;
}

/**
 * The nearest group heading drawn above `rows[index]`, with its index: none outside a group, or under the "At a set time"
 * section's heading or the rest's, which end the search.
 */
export function headingAbove(
  rows: readonly ListRow[],
  index: number,
): { row: Extract<ListRow, { kind: 'group' }>; index: number } | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const r = rows[i];
    if (r?.kind === 'group') return { row: r, index: i };
    if (r?.kind === 'section') return undefined;
  }
  return undefined;
}

/** [VIEW-18] ADR 212: the group of something drawn above `rows[index]` (a drop line, the entry row), as its heading says. */
export const groupAbove = (rows: readonly ListRow[], index: number): string | undefined =>
  headingAbove(rows, index)?.row.group;

/** Whether `el` is in the task list (`TaskList.vue`'s tree): a press there types ahead ([CMD-28]), a drag over it drops on a row (R-256). */
export const inTaskList = (el: Pick<Element, 'closest'> | null | undefined): boolean =>
  el?.closest('[role=tree]') != null;

/**
 * [CMD-55] For each task of `ids`, itself if shown, else its nearest ancestor shown (absent when none is), from an
 * outline in its drawn order (an ancestor before its subtasks, at a lower depth). One walk of the outline, whatever the
 * number of ids (review F2 of fad185b: a scan per id was 10^8 steps with 10,000 selected).
 */
export function shownAncestors(
  outline: readonly { id: string; depth: number }[],
  shown: ReadonlySet<string>,
  ids: readonly string[],
): Map<string, string> {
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
