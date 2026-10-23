// How a view's matches are laid out ([FILT-14], [FILT-15]).
import { sortsSubtasks, type ViewSort } from './sorting';
import { ordinal, type DateField, type Filter } from '@cinnabar/filter';
import type { SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { compareOrder } from './ordering';
import { queryOutlineMarked, queryTasks, type DecodedTask, type OutlineRow, type Schema } from './query';
import { groupBy } from './group-by';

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
  /** With LayoutOptions.groupField: the group the row is shown in (in context mode, an ancestor's group is its subtask's). */
  groupValue?: string | null;
}

export interface LayoutOptions {
  /** [UI-17] Tasks that stopped matching during this visit; they stay visible until their countdown ends. */
  lingering?: ReadonlySet<string>;
  /** [UI-17] The date group each leaving task was drawn in, so it stays in place (its own date may have changed). */
  lingeringGroups?: ReadonlyMap<string, string | null>;
  /** Include each task's value of this field (for grouping by it). */
  groupField?: DateField;
  /** [VIEW-11] The view's sort, as read (`sortingOf`); `manual` (default) keeps sibling order. */
  sort?: ViewSort;
}

type Sortable = OutlineRow & { sort_values?: SqlValue[] };

/** Compares by the sort's fields, empty values last; 0 on a tie ([VIEW-11]). */
function byFields(sort: LayoutOptions['sort']): (a: Sortable, b: Sortable) => number {
  const fields = sort?.kind === 'fields' ? sort.fields : [];
  return (a, b) => {
    for (const [i, f] of fields.entries()) {
      const x = a.sort_values?.[i] ?? null;
      const y = b.sort_values?.[i] ?? null;
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      return ordinal(x, y) * (f.dir === 'desc' ? -1 : 1);
    }
    return 0;
  };
}

export interface Outline {
  items: OutlineItem[];
  /** Number of matching tasks, not counting lingering ones (the view's count, [UI-04]). */
  count: number;
  /** [UI-10] For each task, how many open tasks below it (at any level) the view matches. */
  shownBelow?: Record<string, number>;
}

/** [UI-10] Counts, for every ancestor, the open matching tasks below it. */
function shownBelow(matches: readonly OutlineRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of matches) if (m.status === 'open') for (const a of m.ancestor_ids ?? []) out[a] = (out[a] ?? 0) + 1;
  return out;
}


/** [VIEW-18] Groups in date order, the group with no value first; both modes ask it (R-60). */
const groupOrder = (a: string | null | undefined, b: string | null | undefined) => ordinal(a ?? '', b ?? '');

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
  const lingering = options.lingering ?? new Set<string>();
  const shown = new Map<string, OutlineRow>();
  for (const m of matches) {
    shown.set(m.id, m);
    for (const a of m.ancestor_ids ?? []) {
      const row = rowsById.get(a);
      if (row) shown.set(a, row);
    }
  }
  const childrenOf = new Map<string | null, OutlineRow[]>();
  for (const row of shown.values()) {
    const parent = row.parent_id !== null && shown.has(row.parent_id) ? row.parent_id : null;
    const list = childrenOf.get(parent);
    if (list) list.push(row);
    else childrenOf.set(parent, [row]);
  }
  const items: OutlineItem[] = [];
  const fieldOrder = byFields(options.sort);
  const order = (a: Sortable, b: Sortable) => fieldOrder(a, b) || compareOrder(a, b);
  // [VIEW-11] With "Sort subtasks too" off, only the top level is sorted by the fields.
  const subtasksSorted = !options.sort || sortsSubtasks(options.sort);
  const visit = (parent: string | null, depth: number) => {
    for (const row of (childrenOf.get(parent) ?? []).sort(depth === 0 || subtasksSorted ? order : compareOrder)) {
      const isMatch = matched.has(row.id);
      items.push({ id: row.id, depth, matched: isMatch, dimmed: !isMatch && !lingering.has(row.id) });
      visit(row.id, depth + 1);
    }
  };
  visit(null, 0);
  if (mode === 'flat') {
    // Only the matches: in tree order, or by the sort's fields with tree order breaking ties.
    const flat = items.filter((i) => i.matched || lingering.has(i.id));
    const position = new Map(flat.map((it, i) => [it.id, i]));
    if (options.sort?.kind === 'fields') {
      flat.sort((a, b) => fieldOrder(rowsById.get(a.id) as Sortable, rowsById.get(b.id) as Sortable) || (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
    }
    return {
      count: matches.filter((m) => !lingering.has(m.id)).length,
      items: flat.map((i) => {
        const ancestors = rowsById.get(i.id)?.ancestor_ids ?? [];
        return { id: i.id, depth: 0, matched: true, dimmed: false, breadcrumbIds: [...ancestors].reverse() };
      }),
    };
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id)).length };
}

/** Lays out a view from one query: its matches, its lingering tasks and the ancestors context mode needs (B-51: only those leave the database). */
export async function displayOutline(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat', options: LayoutOptions = {}): Promise<Outline> {
  const sortFields = options.sort?.kind === 'fields' ? options.sort.fields.map((f) => f.field) : [];
  const lingering = options.lingering ?? new Set<string>();
  const all = await queryOutlineMarked(ctx, schema, filter, { groupField: options.groupField, sortFields, kept: [...lingering] });
  const rowsById = new Map(all.map((r) => [r.id, r]));
  const matches = all.filter((r) => r.matched || lingering.has(r.id));
  const below = shownBelow(all.filter((r) => r.matched));
  if (mode === 'context' && options.groupField) return { ...groupedContext(matches, rowsById, options), shownBelow: below };
  const outline = layoutOutline(matches, rowsById, mode, options);
  if (options.groupField) {
    for (const item of outline.items) {
      item.groupValue = options.lingeringGroups?.has(item.id) ? (options.lingeringGroups.get(item.id) ?? null) : (rowsById.get(item.id)?.group_value ?? null);
    }
    outline.items.sort((a, b) => groupOrder(a.groupValue, b.groupValue)); // stable: the layout's order within a group
  }
  return { ...outline, shownBelow: below };
}

/**
 * [FILT-14] Context mode in a view grouped by a date field: each group is laid out on its own, so
 * a parent appears (dimmed) in every group holding matching subtasks of it. Items come in group
 * order, each with the group it's shown in.
 */
function groupedContext(matches: readonly (OutlineRow & { group_value?: string | null })[], rowsById: ReadonlyMap<string, OutlineRow>, options: LayoutOptions): Outline {
  const lingering = options.lingering ?? new Set<string>();
  const groups = groupBy<OutlineRow & { group_value?: string | null }, string, OutlineRow>(matches, (m) => (options.lingeringGroups?.has(m.id) ? options.lingeringGroups.get(m.id) : m.group_value) ?? '');
  const items: OutlineItem[] = [];
  for (const [g, members] of [...groups].sort(([a], [b]) => groupOrder(a, b))) {
    const layout = layoutOutline(members, rowsById, 'context', options);
    for (const item of layout.items) items.push({ ...item, groupValue: g || null });
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id)).length };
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
export async function loadDisplayRows(ctx: CoreContext, schema: Schema, items: readonly OutlineItem[]): Promise<DisplayItem[]> {
  const ids = [...new Set(items.flatMap((i) => [i.id, ...(i.breadcrumbIds ?? [])]))];
  const rows = new Map((await queryTasks(ctx, schema, { ids })).map((r) => [r.id, r]));
  return items.flatMap((i) => {
    const task = rows.get(i.id);
    if (!task) return [];
    return [{ ...i, task, ...(i.breadcrumbIds ? { breadcrumb: i.breadcrumbIds.map((a) => rows.get(a)?.title ?? '') } : {}) }];
  });
}

/** A whole view with full rows (for tests, the agent and small views). */
export async function displayFilter(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat', options: LayoutOptions = {}): Promise<Display> {
  const outline = await displayOutline(ctx, schema, filter, mode, options);
  return { items: await loadDisplayRows(ctx, schema, outline.items), count: outline.count };
}
