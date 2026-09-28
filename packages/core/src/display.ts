// How a view's matches are laid out ([FILT-14], [FILT-15]).
import type { Filter, TaskRow } from '@cmtodo/filter';
import type { CoreContext } from './context';
import { queryOutlineMarked, queryTasks, type OutlineRow, type Schema } from './query';

export interface OutlineItem {
  /** A task row, or the "Show N completed" row under `id` ([UI-14]). */
  kind: 'task' | 'completed-toggle';
  id: string;
  /** Indent level in this view. */
  depth: number;
  /** Whether the task itself matches the view's filter. */
  matched: boolean;
  /** Context-only ancestors are shown dimmed and aren't counted. */
  dimmed: boolean;
  /** Flat mode: ancestor ids, root first ([FILT-15]: the row hints at its parent). */
  breadcrumbIds?: string[];
  /** A done/cancelled child shown under an expanded "Show N completed" row, or a task completed during this visit. */
  completed?: boolean;
  /** For a completed-toggle row: how many completed children it holds, and whether it's expanded. */
  count?: number;
  expanded?: boolean;
  /** With LayoutOptions.groupField: the group the row is shown in (in context mode, an ancestor's group is its subtask's). */
  groupValue?: string | null;
}

export interface LayoutOptions {
  /** [UI-16] `layout_opts.completed_children`. */
  completedChildren?: 'collapsed' | 'hidden';
  /** [UI-15] Parents whose "Show N completed" row is expanded (local-only state). */
  expanded?: ReadonlySet<string>;
  /** [UI-17] Tasks completed during this visit; they stay visible, struck through. */
  lingering?: ReadonlySet<string>;
  /** Include each task's value of this field (for grouping by it). */
  groupField?: 'do_date' | 'due_date' | 'deadline';
  /** [VIEW-11] The view's sort; `manual` (default) keeps sibling order. */
  sort?: { kind: 'manual' } | { kind: 'fields'; fields: readonly { field: string; dir: 'asc' | 'desc' }[] };
}

type Sortable = OutlineRow & { sort_values?: unknown[] };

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
      return (x < y ? -1 : 1) * (f.dir === 'desc' ? -1 : 1);
    }
    return 0;
  };
}

export interface Outline {
  items: OutlineItem[];
  /** Number of matching tasks (the view's count). */
  count: number;
}

const bySiblingOrder = (a: OutlineRow, b: OutlineRow) => a.order_key.localeCompare(b.order_key) || a.id.localeCompare(b.id);

/**
 * `context`: matches appear under their ancestors; ancestors that don't match are dimmed and not
 * counted. `flat`: only matches, in the same tree order, each with a breadcrumb.
 */
export function layoutOutline(
  matches: readonly OutlineRow[],
  rowsById: ReadonlyMap<string, OutlineRow>,
  mode: 'context' | 'flat',
  options: LayoutOptions & { completedChildren?: 'collapsed' | 'hidden'; doneChildren?: readonly OutlineRow[] } = {},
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
  // [UI-14] done/cancelled children of shown tasks that don't match, grouped per parent.
  const doneByParent = new Map<string, OutlineRow[]>();
  if (mode === 'context' && options.completedChildren !== 'hidden') {
    for (const row of options.doneChildren ?? []) {
      if (row.parent_id === null || !shown.has(row.parent_id) || shown.has(row.id)) continue;
      doneByParent.set(row.parent_id, [...(doneByParent.get(row.parent_id) ?? []), row]);
    }
  }
  const items: OutlineItem[] = [];
  const fieldOrder = byFields(options.sort);
  const order = (a: Sortable, b: Sortable) => fieldOrder(a, b) || bySiblingOrder(a, b);
  const visit = (parent: string | null, depth: number) => {
    for (const row of (childrenOf.get(parent) ?? []).sort(order)) {
      const isMatch = matched.has(row.id);
      const done = row.status !== 'open';
      items.push({ kind: 'task', id: row.id, depth, matched: isMatch, dimmed: !isMatch && !lingering.has(row.id), ...(done && lingering.has(row.id) ? { completed: true } : {}) });
      visit(row.id, depth + 1);
      const done_ = doneByParent.get(row.id);
      if (done_?.length) {
        const expanded = options.expanded?.has(row.id) ?? false;
        items.push({ kind: 'completed-toggle', id: row.id, depth: depth + 1, matched: false, dimmed: false, count: done_.length, expanded });
        if (expanded) {
          for (const d of [...done_].sort(bySiblingOrder)) items.push({ kind: 'task', id: d.id, depth: depth + 1, matched: false, dimmed: false, completed: true });
        }
      }
    }
  };
  visit(null, 0);
  if (mode === 'flat') {
    // Only the matches: in tree order, or by the sort's fields with tree order breaking ties.
    const flat = items.filter((i) => i.kind === 'task' && (i.matched || lingering.has(i.id)));
    const position = new Map(flat.map((it, i) => [it.id, i]));
    if (options.sort?.kind === 'fields') {
      flat.sort((a, b) => fieldOrder(rowsById.get(a.id) as Sortable, rowsById.get(b.id) as Sortable) || (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
    }
    return {
      count: matches.length,
      items: flat.map((i) => {
        const ancestors = rowsById.get(i.id)?.ancestor_ids ?? [];
        return { kind: 'task' as const, id: i.id, depth: 0, matched: true, dimmed: false, breadcrumbIds: [...ancestors].reverse(), ...(i.completed ? { completed: true } : {}) };
      }),
    };
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id) || m.status === 'open').length };
}

/**
 * Lays out a view from one query over all tasks: its matches, the ancestors context mode needs
 * and the completed children of shown tasks.
 */
export async function displayOutline(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat', options: LayoutOptions = {}): Promise<Outline> {
  const sortFields = options.sort?.kind === 'fields' ? options.sort.fields.map((f) => f.field) : [];
  const all = await queryOutlineMarked(ctx, schema, filter, options.groupField, sortFields);
  const lingering = options.lingering ?? new Set<string>();
  const rowsById = new Map(all.map((r) => [r.id, r]));
  const matches = all.filter((r) => r.matched || lingering.has(r.id));
  if (mode === 'context' && options.groupField) return groupedContext(matches, rowsById, options);
  const doneChildren = mode === 'context' ? all.filter((r) => r.status !== 'open' && r.parent_id !== null && !r.matched) : [];
  const outline = layoutOutline(matches, rowsById, mode, { ...options, doneChildren });
  if (options.groupField) for (const item of outline.items) item.groupValue = rowsById.get(item.id)?.group_value ?? null;
  return outline;
}

/**
 * [FILT-14] Context mode in a view grouped by a date field: each group is laid out on its own, so
 * a parent appears (dimmed) in every group holding matching subtasks of it. Date groups have no
 * "Show N completed" rows. Items come in group order, each with the group it's shown in.
 */
function groupedContext(matches: readonly (OutlineRow & { group_value?: string | null })[], rowsById: ReadonlyMap<string, OutlineRow>, options: LayoutOptions): Outline {
  const lingering = options.lingering ?? new Set<string>();
  const groups = new Map<string, OutlineRow[]>();
  for (const m of matches) {
    const g = m.group_value ?? '';
    groups.set(g, [...(groups.get(g) ?? []), m]);
  }
  const items: OutlineItem[] = [];
  for (const [g, members] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const layout = layoutOutline(members, rowsById, 'context', { ...options, completedChildren: 'hidden' });
    for (const item of layout.items) items.push({ ...item, groupValue: g || null });
  }
  return { items, count: matches.filter((m) => !lingering.has(m.id) || m.status === 'open').length };
}

export interface DisplayItem extends OutlineItem {
  task: TaskRow;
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
    if (i.kind === 'completed-toggle') return task ? [{ ...i, task }] : [];
    if (!task) return [];
    return [{ ...i, task, ...(i.breadcrumbIds ? { breadcrumb: i.breadcrumbIds.map((a) => String(rows.get(a)?.title ?? '')) } : {}) }];
  });
}

/** A whole view with full rows (for tests, the agent and small views). */
export async function displayFilter(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat', options: LayoutOptions = {}): Promise<Display> {
  const outline = await displayOutline(ctx, schema, filter, mode, options);
  return { items: await loadDisplayRows(ctx, schema, outline.items), count: outline.count };
}
