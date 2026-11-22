// A view's outline: the structure of the tasks it lays out (ids, parents, order, depth), read without full rows.
import {
  compileFilter,
  fromColumn,
  MATCH_ALL,
  quoteIdent,
  type DateField,
  type Filter,
  type Status,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { decodeJson, tasksViewFor, textOrNull, withTasksView, type Schema, type TaskQuery } from './query';
import { groupColumns, groupReader, sortReader, type ListGrouping, type SortValue } from './sort-values';
import { statusOf } from './status';

/** The structure of one task: enough to lay out a view without loading full rows. */
export interface OutlineRow {
  id: string;
  parent_id: string | null;
  order_key: string;
  status: Status;
  depth: number | null;
  /** Nearest first; undefined for tasks caught in a parent cycle. */
  ancestor_ids?: string[];
}

/**
 * Ids and structure of the tasks matching a filter: the fast path for re-querying while the user
 * types, and for laying out a virtualized list whose visible rows load separately ([UI-37]).
 */
export async function queryOutline(ctx: CoreContext, schema: Schema, q: TaskQuery = {}): Promise<OutlineRow[]> {
  const compiled = compileFilter(q.filter ?? MATCH_ALL, schema.compile);
  const view = tasksViewFor(ctx, schema, q.filter ?? MATCH_ALL, q.ids);
  const rows = await ctx.storage.query({
    sql: `${view.sql} SELECT id, parent_id, order_key, status, depth, ancestor_ids FROM tasks_v WHERE ${compiled.sql}${view.only}`,
    params: [...view.params, ...compiled.params, ...view.onlyParams],
  });
  return rows.map(decodeOutlineRow);
}

/** A `tasks_v` row's structure, as an outline holds it. */
const decodeOutlineRow = (r: Row): OutlineRow => ({
  id: r.id as string,
  parent_id: textOrNull(r.parent_id),
  order_key: r.order_key as string,
  status: statusOf(r.status),
  depth: (r.depth as number | null) ?? null,
  ...(r.ancestor_ids === null ? {} : { ancestor_ids: decodeJson<string[]>(r.ancestor_ids, []) }),
});

/**
 * What a view lays out, in one query: the tasks matching `filter`, the tasks `kept` (lingering, [UI-17]), and every
 * ancestor of those, each flagged with whether it matches. B-51: the other tasks stay in the database, so a view
 * over a large account carries only what it shows from the worker to the page.
 */
export async function queryOutlineMarked(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
  o: {
    grouping?: ListGrouping | undefined;
    sortFields?: readonly string[];
    kept?: readonly string[];
    owned?: readonly DateField[];
  } = {},
): Promise<
  (OutlineRow & { matched: boolean; group_value?: string | null; sort_values: SortValue[]; owned: boolean[] })[]
> {
  const { grouping, sortFields = [], kept = [], owned = [] } = o;
  // [VIEW-20] D116: whether each of `owned` is the task's own (not inherited), for the "At a set time" section.
  const ownedColumns = owned.map((f, i) => `, (${quoteIdent(fromColumn(f))} = id) AS o${i}`).join('');
  const compiled = compileFilter(filter, schema.compile);
  // [DATA-48] [UI-101] A date with a fixed time is grouped and sorted by its local day, a built-in date by its time too.
  const group = grouping ? groupColumns(grouping) : '';
  const readGroup = grouping && groupReader(grouping);
  const sort = sortReader(schema.filter, sortFields);
  // `marked` is read three times, so SQLite builds it once; only the shown rows leave the database.
  const rows = await ctx.storage.query({
    sql: `${withTasksView(ctx, schema)},
marked AS MATERIALIZED (SELECT id, parent_id, order_key, status, depth, ancestor_ids, (${compiled.sql}) AS matched${group}${sort.columns}${ownedColumns} FROM tasks_v),
shown(id) AS (SELECT id FROM marked WHERE matched OR id IN (SELECT value FROM json_each(?)))
SELECT * FROM marked
 WHERE id IN (SELECT id FROM shown)
    OR id IN (SELECT a.value FROM marked m JOIN shown s ON s.id = m.id, json_each(m.ancestor_ids) a)`,
    params: [...compiled.params, JSON.stringify(kept)],
  });
  const { timeZone } = ctx.clock;
  return rows.map((r) => ({
    ...decodeOutlineRow(r),
    matched: r.matched === 1,
    ...(readGroup ? { group_value: readGroup(r, timeZone) } : {}),
    sort_values: sort.valuesOf(r, timeZone),
    owned: owned.map((_, i) => r[`o${i}`] === 1),
  }));
}
