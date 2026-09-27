// How a view's matches are laid out ([FILT-14], [FILT-15]).
import type { Filter, TaskRow } from '@cmtodo/filter';
import type { CoreContext } from './context';
import { queryOutline, queryTasks, type OutlineRow, type Schema } from './query';

export interface OutlineItem {
  id: string;
  /** Indent level in this view. */
  depth: number;
  /** Whether the task itself matches the view's filter. */
  matched: boolean;
  /** Context-only ancestors are shown dimmed and aren't counted. */
  dimmed: boolean;
  /** Flat mode: ancestor ids, root first (titles come with the rows). */
  breadcrumbIds?: string[];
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
export function layoutOutline(matches: readonly OutlineRow[], rowsById: ReadonlyMap<string, OutlineRow>, mode: 'context' | 'flat'): Outline {
  const matched = new Set(matches.map((m) => m.id));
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
  const visit = (parent: string | null, depth: number) => {
    for (const row of (childrenOf.get(parent) ?? []).sort(bySiblingOrder)) {
      const isMatch = matched.has(row.id);
      items.push({ id: row.id, depth, matched: isMatch, dimmed: !isMatch });
      visit(row.id, depth + 1);
    }
  };
  visit(null, 0);
  if (mode === 'flat') {
    return {
      count: matches.length,
      items: items.filter((i) => i.matched).map((i) => {
        const ancestors = rowsById.get(i.id)?.ancestor_ids ?? [];
        return { id: i.id, depth: 0, matched: true, dimmed: false, breadcrumbIds: [...ancestors].reverse() };
      }),
    };
  }
  return { items, count: matches.length };
}

/** Queries a filter's outline, plus the ancestors context mode needs, and lays it out. */
export async function displayOutline(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat'): Promise<Outline> {
  const matches = await queryOutline(ctx, schema, { filter });
  const rowsById = new Map(matches.map((m) => [m.id, m]));
  const missing = [...new Set(matches.flatMap((m) => m.ancestor_ids ?? []))].filter((id) => !rowsById.has(id));
  if (missing.length) for (const r of await queryOutline(ctx, schema, { ids: missing })) rowsById.set(r.id, r);
  return layoutOutline(matches, rowsById, mode);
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
    if (!task) return [];
    return [{ ...i, task, ...(i.breadcrumbIds ? { breadcrumb: i.breadcrumbIds.map((a) => String(rows.get(a)?.title ?? '')) } : {}) }];
  });
}

/** A whole view with full rows (for tests, the agent and small views). */
export async function displayFilter(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat'): Promise<Display> {
  const outline = await displayOutline(ctx, schema, filter, mode);
  return { items: await loadDisplayRows(ctx, schema, outline.items), count: outline.count };
}
