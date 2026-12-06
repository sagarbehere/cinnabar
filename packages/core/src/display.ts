// How a view's matches are laid out ([FILT-14], [FILT-15]).
import { sortsSubtasks, timesFirst, type SortField, type ViewSort } from './sorting';
import { compareSectionTimes, sectionTime } from './time-section';
import { type DateField, type Filter, type IsoDate } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { compareOrder } from './ordering';
import { inTreeOrder } from './tree';
import { compareSortValues, isDay, type ListGrouping, type SortValue } from './sort-values';
import { queryOutlineMarked, type OutlineRow } from './outline';
import { queryTasks, type DecodedTask, type Schema } from './query';
import { groupBy } from './group-by';
import { groupOrderOf } from './grouping';

/** A task in a view: a view shows only its matches and their context (ADR 023). */
export interface OutlineItem {
  id: string;
  /** Indent level in this view. */
  depth: number;
  /** Whether the task itself matches the view's filter. */
  matched: boolean;
  /** Context-only ancestors are shown dimmed and aren't counted. */
  dimmed: boolean;
  /** Flat mode: ancestor ids, root first ([FILT-15]: the row hints at its parent). */
  breadcrumbIds?: string[];
  /** With LayoutOptions.grouping: the group the row is shown in (in context mode, an ancestor's group is its subtask's). */
  groupValue?: string | null;
  /** [VIEW-20] Shown in the "At a set time" section (ADR 203), flat, with `breadcrumbIds`: its time decides its place. */
  timed?: true;
  /** [VIEW-20] The time it is shown at there (`HH:MM`), which a task leaving keeps ([UI-17], [CMD-33]: `KeptPlace.time`). */
  time?: string;
  /** [VIEW-11] In a view sorted by fields, the values its place was decided by, which a task leaving keeps ([UI-17], [CMD-33]: `KeptPlace.sort`). */
  sortValues?: readonly SortValue[];
  /**
   * [VIEW-18] B-168: shown in the "At a set time" section of a grouped view, the group its task is in by its value, though the
   * section draws it in none (and the tree may not draw it, D117): the group a task made beside it lands in ([CMD-29]).
   */
  taskGroup?: string | null;
  /**
   * [UI-10] ADR 212's amendment, point 9: in context mode in a grouped view, how many open tasks below it this group draws,
   * when fewer than the view draws (`Outline.shownBelow`): its open-subtasks chip's label adds "· 1 in this group".
   */
  shownInGroup?: number;
}

/**
 * [UI-17] [CMD-33] Where a task that starts to leave was drawn, which it keeps until it goes, whatever it holds now: its
 * group ([VIEW-18]), its time in the "At a set time" section ([VIEW-20]), and the values a sort by fields placed it by
 * ([VIEW-11]: a task reopened in the Logbook has no completion time now, which would sort it last). `keptPlaces` reads it.
 */
export interface KeptPlace {
  group?: string | null;
  time?: string;
  sort?: readonly SortValue[];
}

/**
 * [UI-17] [CMD-33] Each task's place as drawn in `items`, read from its own row: a parent drawn dimmed for context in a
 * later group ([FILT-14]) is not where it is. Called as tasks start to leave, on the outline drawn before the change.
 */
export function keptPlaces(items: readonly OutlineItem[]): Map<string, KeptPlace> {
  const out = new Map<string, KeptPlace>();
  for (const i of items) {
    if (!i.matched) continue;
    out.set(i.id, {
      ...(i.groupValue !== undefined ? { group: i.groupValue } : {}),
      ...(i.time !== undefined ? { time: i.time } : {}),
      ...(i.sortValues ? { sort: i.sortValues } : {}),
    });
  }
  return out;
}

const NOTHING_LEAVING: ReadonlyMap<string, KeptPlace> = new Map();

export interface LayoutOptions {
  /** [UI-17] Tasks that stopped matching during this visit, each with its place as drawn: they stay there until their countdown ends. */
  lingering?: ReadonlyMap<string, KeptPlace>;
  /** [VIEW-18] What the list is grouped by (`listGroupingOf`): each task's group read with it, the groups in its order. */
  grouping?: ListGrouping;
  /** [VIEW-11] The view's sort, as read (`sortingOf`); `manual` (default) keeps sibling order. */
  sort?: ViewSort;
  /**
   * [CMD-29] Tasks drawn as context (dimmed, with their ancestors) though nothing below them matches: the entry row's parent,
   * so a task's pinned view with no open subtask draws that task above the row, as it will once the new task is made.
   * In context mode, not grouped by a date.
   */
  context?: ReadonlySet<string>;
}

type Sortable = OutlineRow & { sort_values?: SortValue[] };

/** Compares by the sort's fields (`compareSortValues`: empty values last, a date's times first, [UI-101]); 0 on a tie ([VIEW-11]). */
function byFields(sort: LayoutOptions['sort']): (a: Sortable, b: Sortable) => number {
  const fields = sort?.kind === 'fields' ? sort.fields : [];
  return (a, b) => {
    for (const [i, f] of fields.entries()) {
      const c = compareSortValues(a.sort_values?.[i] ?? null, b.sort_values?.[i] ?? null, f.dir);
      if (c !== 0) return c;
    }
    return 0;
  };
}

export interface Outline {
  items: OutlineItem[];
  /**
   * The list as shown: its matching tasks, not counting lingering ones. The quick filter's "N of M shown" reads it
   * ([UI-59]), and the header's count falls back to it for a view whose count can't be read; the view's count is `viewCounts`'.
   */
  count: number;
  /** [UI-10] For each task, how many open tasks below it (at any level) the view matches. */
  shownBelow?: Record<string, number>;
  /**
   * [UI-43] ADR 212's amendment (b): in a grouped view, how many tasks each group holds ('' "No value"), its matches only,
   * no dimmed parent and no task leaving, as `count` ([UI-04]; R-504: counted once, here).
   */
  groupCounts?: Record<string, number>;
}

/** [UI-10] Counts, for every ancestor, the open matching tasks below it. */
function shownBelow(matches: readonly OutlineRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of matches) if (m.status === 'open') for (const a of m.ancestor_ids ?? []) out[a] = (out[a] ?? 0) + 1;
  return out;
}

/**
 * `context`: matches appear under their ancestors; ancestors that don't match are dimmed and not
 * counted. `flat`: only matches, in the same tree order, each with a breadcrumb.
 */
function layoutOutline(
  matches: readonly OutlineRow[],
  rowsById: ReadonlyMap<string, OutlineRow>,
  mode: 'context' | 'flat',
  options: LayoutOptions = {},
): Outline {
  const matched = new Set(matches.map((m) => m.id));
  const lingering = options.lingering ?? NOTHING_LEAVING;
  const shown = new Map<string, OutlineRow>();
  const context =
    mode === 'context' && !options.grouping ? [...(options.context ?? [])].flatMap((id) => rowsById.get(id) ?? []) : [];
  for (const m of [...matches, ...context]) {
    shown.set(m.id, m);
    for (const a of m.ancestor_ids ?? []) {
      const row = rowsById.get(a);
      if (row) shown.set(a, row);
    }
  }
  const fieldOrder = byFields(options.sort);
  const order = (a: Sortable, b: Sortable) => fieldOrder(a, b) || compareOrder(a, b);
  /** A match's values in a view sorted by fields, kept by a task that starts to leave. */
  const sortedBy = (row: Sortable | undefined) =>
    options.sort?.kind === 'fields' && row && matched.has(row.id) && row.sort_values
      ? { sortValues: row.sort_values }
      : {};
  // [VIEW-11] With "Sort subtasks too" off, only the top level is sorted by the fields.
  const subtasksSorted = !options.sort || sortsSubtasks(options.sort);
  const items: OutlineItem[] = inTreeOrder(shown.values(), (depth) =>
    depth === 0 || subtasksSorted ? order : compareOrder,
  ).map(({ row, depth }) => {
    const isMatch = matched.has(row.id);
    return { id: row.id, depth, matched: isMatch, dimmed: !isMatch && !lingering.has(row.id), ...sortedBy(row) };
  });
  if (mode === 'flat') {
    // Only the matches: in tree order, or by the sort's fields with tree order breaking ties.
    const flat = items.filter((i) => i.matched || lingering.has(i.id));
    const position = new Map(flat.map((it, i) => [it.id, i]));
    if (options.sort?.kind === 'fields') {
      flat.sort(
        (a, b) =>
          fieldOrder(rowsById.get(a.id) as Sortable, rowsById.get(b.id) as Sortable) ||
          (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0),
      );
    }
    return {
      count: matches.filter((m) => !lingering.has(m.id)).length,
      items: flat.map((i) => {
        const ancestors = rowsById.get(i.id)?.ancestor_ids ?? [];
        return {
          id: i.id,
          depth: 0,
          matched: true,
          dimmed: false,
          breadcrumbIds: [...ancestors].reverse(),
          ...sortedBy(rowsById.get(i.id)),
        };
      }),
    };
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id)).length };
}

/** Lays out a view from one query: its matches, its lingering tasks and the ancestors context mode needs (B-51: only those leave the database). */
export async function displayOutline(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
  mode: 'context' | 'flat',
  options: LayoutOptions = {},
): Promise<Outline> {
  const times = options.sort ? timesFirst(options.sort) : undefined;
  const sortFields =
    options.sort?.kind === 'fields' ? options.sort.fields.map((f) => f.field) : times ? [...TIME_SECTION_FIELDS] : [];
  const lingering = options.lingering ?? NOTHING_LEAVING;
  const all = keptSort(
    await queryOutlineMarked(ctx, schema, filter, {
      grouping: options.grouping,
      sortFields,
      kept: [...lingering.keys(), ...(options.context ?? [])],
      owned: times ? TIME_SECTION_FIELDS : [],
    }),
    lingering,
  );
  const rowsById = new Map(all.map((r) => [r.id, r]));
  const matches = all.filter((r) => r.matched || lingering.has(r.id));
  const below = shownBelow(all.filter((r) => r.matched));
  if (times) {
    const section = timeSection(matches, rowsById, {
      today: ctx.clock.today() as IsoDate,
      dir: times,
      leaving: lingering,
      grouped: !!options.grouping,
    });
    if (section.length) {
      const inSection = new Set(section.map((i) => i.id));
      const rest = layoutCounted(
        matches.filter((m) => !inSection.has(m.id)),
        rowsById,
        { mode, options, below },
      );
      return {
        ...rest,
        items: [...section, ...rest.items],
        count: rest.count + section.filter((i) => !lingering.has(i.id)).length,
        shownBelow: below,
      }; // its groups' counts too
    }
  }
  return { ...layoutCounted(matches, rowsById, { mode, options, below }), shownBelow: below };
}

/** [UI-17] [CMD-33] The rows with each leaving task's values as it was sorted by when it started to leave (`KeptPlace.sort`). */
function keptSort<R extends { id: string; sort_values: SortValue[] }>(
  rows: R[],
  kept: ReadonlyMap<string, KeptPlace>,
): R[] {
  if (!kept.size) return rows;
  return rows.map((r) => {
    const values = kept.get(r.id)?.sort;
    return values ? { ...r, sort_values: [...values] } : r;
  });
}

/** `layoutRest`, with each row's count in its group where a grouped view draws a tree ([UI-10], `countInGroups`). */
function layoutCounted(
  matches: Parameters<typeof layoutRest>[0],
  rowsById: Parameters<typeof layoutRest>[1],
  o: { mode: 'context' | 'flat'; options: LayoutOptions; below: Readonly<Record<string, number>> },
): Outline {
  const rest = layoutRest(matches, rowsById, o.mode, o.options);
  if (!o.options.grouping) return rest;
  const lingering = o.options.lingering ?? NOTHING_LEAVING;
  // [UI-17] R-504: a task leaving is drawn, but no group counts it, as the view's count doesn't
  const counted = groupBy(
    rest.items.filter((i) => i.matched && !lingering.has(i.id)),
    (i) => i.groupValue ?? '',
  );
  if (o.mode === 'context') countInGroups(rest.items, counted, rowsById, o.below);
  return { ...rest, groupCounts: Object.fromEntries([...counted].map(([g, items]) => [g, items.length])) };
}

/**
 * [UI-10] ADR 212's amendment, point 9 (A5): each row's open matching tasks drawn below it in its own group, kept as
 * `shownInGroup` where that is fewer than the view draws below it (a parent drawn in several groups, [FILT-14]).
 */
function countInGroups(
  items: OutlineItem[],
  counted: ReadonlyMap<string, readonly OutlineItem[]>,
  rowsById: ReadonlyMap<string, OutlineRow>,
  below: Readonly<Record<string, number>>,
) {
  // R-504: `shownBelow`'s rule, applied to each group's matches (no task leaving), so a group never counts more than the view
  const inGroup = new Map(
    [...counted].map(([g, members]) => [g, shownBelow(members.flatMap((m) => rowsById.get(m.id) ?? []))]),
  );
  for (const item of items) {
    const n = inGroup.get(item.groupValue ?? '')?.[item.id] ?? 0;
    if (n < (below[item.id] ?? 0)) item.shownInGroup = n;
  }
}

/** [VIEW-20] The fields whose shown day and time decide a task's place in the "At a set time" section: do and due, its own (D116). */
// arch-exception(builtin-field-list): ADR 203 decision 2 names these two (an appointment's dates; a deadline is a limit), no catalogue property
const TIME_SECTION_FIELDS = ['do_date', 'due_date'] as const satisfies readonly DateField[];

/**
 * [VIEW-20] ADR 203: the open matches at a set time today of their own (D116), flat, by their time in `dir`, equal times in the tree's order, each
 * with its ancestors as the "↳" hint. Read from the sort values the query gave for do and due (`sortReader`, [DATA-48]). A task
 * leaving that was drawn there (`leaving`, [UI-17], [CMD-33]) stays at the time it was drawn at, whatever it holds now.
 */
function timeSection(
  matches: readonly (Sortable & { matched: boolean; owned: boolean[]; group_value?: string | null })[],
  rowsById: ReadonlyMap<string, OutlineRow>,
  o: { today: IsoDate; dir: SortField['dir']; leaving: ReadonlyMap<string, KeptPlace>; grouped: boolean },
): OutlineItem[] {
  const { today, dir } = o;
  const timed = matches.flatMap((m) => {
    const kept = o.leaving.get(m.id)?.time;
    if (kept !== undefined) return [{ row: m, time: kept }];
    if (!m.matched || m.status !== 'open') return [];
    // D116: a date the task inherits puts its parent there, not it again: only its own count
    const [doDate, due] = TIME_SECTION_FIELDS.map((_, i) => {
      const v = m.sort_values?.[i];
      return m.owned[i] && isDay(v) ? v : null;
    });
    const time = sectionTime(doDate, due, today);
    return time === null ? [] : [{ row: m, time }];
  });
  if (!timed.length) return [];
  // The tree's order, for equal times: each task and ancestor walked once (review F1 of dad6576: a copy per descendant grew as n²).
  const tree = new Map<string, OutlineRow>();
  for (const t of timed) {
    tree.set(t.row.id, t.row);
    for (const a of t.row.ancestor_ids ?? []) {
      const row = rowsById.get(a); // every match's ancestors are in the query's rows
      if (row) tree.set(a, row);
    }
  }
  const treePosition = new Map(inTreeOrder(tree.values(), () => compareOrder).map(({ row }, i) => [row.id, i]));
  timed.sort(
    (a, b) =>
      compareSectionTimes(a.time, b.time, dir) || (treePosition.get(a.row.id) ?? 0) - (treePosition.get(b.row.id) ?? 0),
  );
  return timed.map(({ row, time }) => ({
    id: row.id,
    depth: 0,
    matched: true,
    dimmed: false,
    breadcrumbIds: [...(row.ancestor_ids ?? [])].reverse(),
    timed: true,
    time,
    ...(o.grouped ? { taskGroup: row.group_value ?? null } : {}),
  }));
}

/** Lays out the matches outside the "At a set time" section (all of them, without one), as a view without it does. */
function layoutRest(
  matches: readonly (OutlineRow & { matched: boolean; group_value?: string | null })[],
  rowsById: ReadonlyMap<string, OutlineRow & { group_value?: string | null }>,
  mode: 'context' | 'flat',
  options: LayoutOptions,
): Outline {
  if (mode === 'context' && options.grouping) return groupedContext(matches, rowsById, options);
  const outline = layoutOutline(matches, rowsById, mode, options);
  if (options.grouping) {
    const order = groupOrderOf(options.grouping);
    for (const item of outline.items) {
      const kept = options.lingering?.get(item.id)?.group;
      item.groupValue = kept !== undefined ? kept : (rowsById.get(item.id)?.group_value ?? null);
    }
    outline.items.sort((a, b) => order(a.groupValue, b.groupValue)); // stable: the layout's order within a group
  }
  return outline;
}

/**
 * [FILT-14] Context mode in a grouped view (a date, a choice property): each group is laid out on its own, so
 * a parent appears (dimmed) in every group holding matching subtasks of it. Items come in group
 * order, each with the group it's shown in.
 */
function groupedContext(
  matches: readonly (OutlineRow & { group_value?: string | null })[],
  rowsById: ReadonlyMap<string, OutlineRow>,
  options: LayoutOptions,
): Outline {
  const lingering = options.lingering ?? NOTHING_LEAVING;
  const groups = groupBy<OutlineRow & { group_value?: string | null }, string, OutlineRow>(matches, (m) => {
    const kept = options.lingering?.get(m.id)?.group;
    return (kept !== undefined ? kept : m.group_value) ?? '';
  });
  const items: OutlineItem[] = [];
  const order = groupOrderOf(options.grouping);
  for (const [g, members] of [...groups].sort(([a], [b]) => order(a, b))) {
    const layout = layoutOutline(members, rowsById, 'context', options);
    for (const item of layout.items) items.push({ ...item, groupValue: g || null });
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id)).length };
}

/**
 * [CMD-61] A repeating task's held rows: what was drawn of it (it, then the rows below it) when it was completed, and where:
 * `index`, how many of the rows drawn before it are rows the list still draws live (not held).
 */
export interface HeldRows {
  index: number;
  items: readonly OutlineItem[];
}

/**
 * [CMD-61] ADR 204 decision 21: what is drawn of each of `ids` in `items` (the outline as drawn, `heldIds` its rows held
 * already): its row where it matches, and the rows below it, deeper; a task drawn inside another's is part of that one.
 * One pass, so a selection of every task costs the outline once.
 */
export function drawnBranches(
  items: readonly OutlineItem[],
  ids: ReadonlySet<string>,
  heldIds: ReadonlySet<string>,
): Map<string, HeldRows> {
  const out = new Map<string, HeldRows>();
  let live = 0;
  let open: { depth: number; items: OutlineItem[] } | null = null;
  for (const item of items) {
    if (open && item.depth > open.depth) {
      open.items.push(item);
      continue;
    }
    open = null;
    if (ids.has(item.id) && item.matched && !out.has(item.id)) {
      const branch = { index: live, items: [item] };
      out.set(item.id, branch);
      open = { depth: item.depth, items: branch.items };
    } else if (!heldIds.has(item.id)) live++;
  }
  return out;
}

/**
 * [CMD-61] ADR 204 decision 21: the outline with each held task's rows as they were drawn, where they were, and every
 * live row of a held task left out while it is held (where it now matches, or as a parent's context). Each goes after
 * as many live rows as it was drawn after (`HeldRows.index`), so one that ends first doesn't move the others.
 */
export function withHeld(items: readonly OutlineItem[], held: readonly HeldRows[]): OutlineItem[] {
  const heldIds = new Set(held.flatMap((h) => h.items.map((i) => i.id)));
  const out = items.filter((i) => !heldIds.has(i.id));
  let inserted = 0;
  for (const h of [...held].sort((a, b) => a.index - b.index)) {
    out.splice(Math.min(h.index + inserted, out.length), 0, ...h.items);
    inserted += h.items.length;
  }
  return out;
}

export interface DisplayItem extends OutlineItem {
  task: DecodedTask;
  /** Flat mode: ancestor titles, root first. */
  breadcrumb?: string[];
}

export interface Display {
  items: DisplayItem[];
  count: number;
}

/** Loads full rows for some outline items (e.g. the visible window of a virtualized list). */
export async function loadDisplayRows(
  ctx: CoreContext,
  schema: Schema,
  items: readonly OutlineItem[],
): Promise<DisplayItem[]> {
  const ids = [...new Set(items.flatMap((i) => [i.id, ...(i.breadcrumbIds ?? [])]))];
  const rows = new Map((await queryTasks(ctx, schema, { ids })).map((r) => [r.id, r]));
  return items.flatMap((i) => {
    const task = rows.get(i.id);
    if (!task) return [];
    return [
      { ...i, task, ...(i.breadcrumbIds ? { breadcrumb: i.breadcrumbIds.map((a) => rows.get(a)?.title ?? '') } : {}) },
    ];
  });
}

/** A whole filter's list with full rows (tests, and small lists); a view's list is `readViewList`'s. */
export async function displayFilter(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
  mode: 'context' | 'flat',
  options: LayoutOptions = {},
): Promise<Display> {
  const outline = await displayOutline(ctx, schema, filter, mode, options);
  return { items: await loadDisplayRows(ctx, schema, outline.items), count: outline.count };
}
