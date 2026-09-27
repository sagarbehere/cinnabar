// How a view's matches are laid out ([FILT-14], [FILT-15]).
import { compileFilter, type Filter, type TaskRow } from '@cmtodo/filter';
import type { CoreContext } from './context';
import { decodeTaskRow, queryTasks, withTasksView, type Schema } from './query';

export interface DisplayItem {
  task: TaskRow;
  /** Indent level in this view. */
  depth: number;
  /** Whether the task itself matches the view's filter. */
  matched: boolean;
  /** Context-only ancestors are shown dimmed and aren't counted. */
  dimmed: boolean;
  /** Flat mode: ancestor titles, root first. */
  breadcrumb?: string[];
}

export interface Display {
  items: DisplayItem[];
  /** Number of matching tasks (the view's count). */
  count: number;
}

const bySiblingOrder = (a: TaskRow, b: TaskRow) =>
  String(a.order_key).localeCompare(String(b.order_key)) || a.id.localeCompare(b.id);

/**
 * `context`: matches appear under their ancestors; ancestors that don't match are dimmed and not
 * counted. `flat`: only matches, each with a breadcrumb.
 */
export function layoutTasks(matches: readonly TaskRow[], rowsById: ReadonlyMap<string, TaskRow>, mode: 'context' | 'flat'): Display {
  const matched = new Set(matches.map((m) => m.id));
  const title = (id: string) => String(rowsById.get(id)?.title ?? '');

  const shown = new Map<string, TaskRow>();
  for (const m of matches) {
    shown.set(m.id, m);
    for (const a of m.ancestor_ids ?? []) {
      const row = rowsById.get(a);
      if (row) shown.set(a, row);
    }
  }
  const childrenOf = new Map<string | null, TaskRow[]>();
  for (const row of shown.values()) {
    const parent = typeof row.parent_id === 'string' && shown.has(row.parent_id) ? row.parent_id : null;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), row]);
  }
  const items: DisplayItem[] = [];
  const visit = (parent: string | null, depth: number) => {
    for (const row of (childrenOf.get(parent) ?? []).sort(bySiblingOrder)) {
      const isMatch = matched.has(row.id);
      items.push({ task: row, depth, matched: isMatch, dimmed: !isMatch });
      visit(row.id, depth + 1);
    }
  };
  visit(null, 0);
  if (mode === 'flat') {
    // Same (tree) order as context mode, but only the matches, each with a breadcrumb.
    return {
      count: matches.length,
      items: items
        .filter((i) => i.matched)
        .map(({ task }) => ({ task, depth: 0, matched: true, dimmed: false, breadcrumb: [...(task.ancestor_ids ?? [])].reverse().map(title) })),
    };
  }
  return { items, count: matches.length };
}

/** Queries a filter and lays out the result, loading the ancestors context mode needs. */
export async function displayFilter(ctx: CoreContext, schema: Schema, filter: Filter, mode: 'context' | 'flat'): Promise<Display> {
  const matches = await queryTasks(ctx, schema, { filter });
  const ancestorIds = [...new Set(matches.flatMap((m) => m.ancestor_ids ?? []))];
  const rowsById = new Map(matches.map((m) => [m.id, m]));
  if (ancestorIds.length) {
    const all = compileFilter({ all: [] }, schema.compile);
    const rows = await ctx.storage.query({
      sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE ${all.sql} AND id IN (${ancestorIds.map(() => '?').join(', ')})`,
      params: [...all.params, ...ancestorIds],
    });
    for (const r of rows) rowsById.set(r.id as string, decodeTaskRow(r, schema));
  }
  return layoutTasks(matches, rowsById, mode);
}
