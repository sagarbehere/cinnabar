// ADR 250 decisions 12 and 13: what the agent's reads over tasks read (`run_view`, `query`, `get_task`), as values: a
// view's list as the app reads it, an ad-hoc filter's matches, and each listed task read as `get_task` reads it, in
// brief. `apps/agent` pages the lists and lays the answers out.
import {
  formatFilter,
  isKnownFilter,
  parseFilter,
  validateFilter,
  type Filter,
  type FlagField,
} from '@cinnabar/filter';
import type { CoreContext } from '../context';
import { displayOutline, type OutlineItem } from '../display';
import { decodedTasksOf, type DecodedTask, type Schema } from '../query';
import { taskAsRead, type TaskAsRead } from '../task-as-read';
import { filterCount, type ViewCount } from '../view-counts';
import { readViewList } from '../view-list';
import { findView } from '../views';

/** [AGENT-03] A task as a list names it: `get_task`'s reading, in brief (no notes, each flag by its value). */
interface ListedTask {
  id: string;
  title: string;
  status: TaskAsRead['status'];
  /** [DATA-69] A task, or a reminder. */
  kind: TaskAsRead['kind'];
  parent: TaskAsRead['parent'];
  /** Each date it shows, by field; one it doesn't show is left out. */
  dates: Partial<TaskAsRead['dates']>;
  flags: Record<FlagField, boolean>;
  tags: readonly string[];
  properties: TaskAsRead['properties'];
  /** Its repeat in the canonical phrase; null when it doesn't repeat, or its rule can't be read. */
  repeat: string | null;
  hasNotes: boolean;
}

/** [AGENT-03] A task as a list names it, read as `get_task` reads it, in the clock's zone (the home zone's, for the agent). */
function listedTask(r: TaskAsRead): ListedTask {
  return {
    id: r.id,
    title: r.title,
    status: r.status,
    kind: r.kind,
    parent: r.parent,
    dates: Object.fromEntries(Object.entries(r.dates).filter(([, d]) => d !== null)),
    flags: Object.fromEntries(Object.entries(r.flags).map(([f, v]) => [f, v.value])) as Record<FlagField, boolean>,
    tags: r.tags,
    properties: r.properties,
    repeat: r.repeat?.phrase ?? null,
    hasNotes: (r.notes ?? '') !== '',
  };
}

/** [AGENT-03] An item of a list: where the list shows the task, and the task. */
export interface ListedItem {
  /** Its indent in the list. */
  depth: number;
  /** [FILT-14] Shown only for the tasks below it, which match; it doesn't match itself. */
  context: boolean;
  /** [VIEW-18] The group it is shown in, by its value; absent when the list isn't grouped. */
  group?: string | null;
  /** [VIEW-20] Shown in the "At a set time" section, at this time. */
  time?: string;
  /** [UI-10] How many open tasks below it the list matches. */
  openBelow: number;
  task: ListedTask;
}

/**
 * [AGENT-03] The tasks of `items`, a page of a list's outline, each with its place: one read for the page's tasks. A task
 * the outline lists is live in the same read (the agent reads in one job of its queue), so each has its task.
 */
export async function listedItems(
  ctx: CoreContext,
  schema: Schema,
  items: readonly OutlineItem[],
  shownBelow: Readonly<Record<string, number>> = {},
): Promise<ListedItem[]> {
  const tasks = new Map(
    (await decodedTasksOf(ctx, schema, [...new Set(items.map((i) => i.id))])).map((t) => [t.id, t]),
  );
  return items.map((i) => ({
    depth: i.depth,
    context: !i.matched,
    ...(i.groupValue !== undefined ? { group: i.groupValue } : {}),
    ...(i.timed && i.time !== undefined ? { time: i.time } : {}),
    openBelow: shownBelow[i.id] ?? 0,
    task: listedTask(taskAsRead(tasks.get(i.id) as DecodedTask, schema, ctx.clock)), // live in this same read
  }));
}

/** [AGENT-03] A view run: gone, needing repair (with why), or its list's outline, the tasks shown and its count. */
export type ViewRun =
  | { kind: 'gone' }
  | { kind: 'needsRepair'; name: string; reasons: readonly string[] }
  | {
      kind: 'list';
      name: string;
      items: readonly OutlineItem[];
      shownBelow: Readonly<Record<string, number>>;
      /** [VIEW-18] The notice of a grouping gone, the list shown ungrouped. */
      groupingGone: string | null;
      /** [UI-04] The tasks it matches, as the header counts them. */
      count: ViewCount;
    };

/** [AGENT-03] What `run_view` answers for an id that names no live view. */
export const VIEW_GONE_TEXT = 'There’s no view with that id: list_views lists them.';

/** [AGENT-03] `run_view`: the view `id` read as the app reads its list (`readViewList`), its count as its header's. */
export async function viewRun(ctx: CoreContext, schema: Schema, id: string): Promise<ViewRun> {
  const view = await findView(ctx, id);
  if (!view) return { kind: 'gone' };
  const list = await readViewList(ctx, schema, view);
  if (list.kind === 'needsRepair') return { kind: 'needsRepair', name: view.name, reasons: list.reasons };
  return {
    kind: 'list',
    name: view.name,
    items: list.outline.items,
    shownBelow: list.outline.shownBelow ?? {},
    groupingGone: list.groupingGone ?? null,
    count: await filterCount(ctx, schema, view.filter), // as `viewCounts` counts a view whose list reads
  };
}

/** [AGENT-05] What `query` is asked: one of a filter's text, its tree, or a WHERE expression over `tasks_v`. */
export interface QueryInput {
  filter?: string | undefined;
  ast?: unknown;
  sql_where?: string | undefined;
}

/** [AGENT-05] What `query` answers when it isn't given exactly one form. */
export const ONE_QUERY_FORM_TEXT = 'Give exactly one of filter, ast or sql_where.';

/**
 * [AGENT-05] [FILT-11] [FILT-18] The filter a `query` asks for, or why it can't be read: text through the filter's
 * parser (its problem naming the place), a tree that must be a filter, a WHERE expression as a raw `sql` node; each
 * then checked as a view's filter is (`validateFilter`, which holds a raw node to the read-only check).
 */
export function queryFilter(schema: Schema, q: QueryInput): { filter: Filter } | { problem: string } {
  const given = [q.filter, q.ast, q.sql_where].filter((v) => v !== undefined);
  if (given.length !== 1) return { problem: ONE_QUERY_FORM_TEXT };
  let filter: Filter;
  if (q.filter !== undefined) {
    const parsed = parseFilter(q.filter, schema.filter);
    if (!parsed.ok)
      return { problem: `${parsed.error.message} (line ${parsed.error.line}, column ${parsed.error.column})` };
    filter = parsed.filter;
  } else if (q.sql_where !== undefined) filter = { sql: q.sql_where };
  else if (isKnownFilter(q.ast)) filter = q.ast as Filter;
  else return { problem: 'That ast isn’t a filter: its forms are in the ast field’s description.' };
  const issues = validateFilter(filter, schema.filter);
  return issues.length ? { problem: issues.map((i) => i.message).join(' ') } : { filter };
}

/** [AGENT-05] `query`'s `explain`: the filter as the language writes it, and what it matches as a view would count it. */
export async function explainQuery(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
): Promise<{ filter: string; count: ViewCount }> {
  return { filter: formatFilter(filter, schema.filter), count: await filterCount(ctx, schema, filter) };
}

/** [AGENT-05] `query`'s matches: flat, in the tree's order, each once ([FILT-15]). */
export async function queryRun(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
): Promise<{ items: readonly OutlineItem[]; shownBelow: Readonly<Record<string, number>> }> {
  const outline = await displayOutline(ctx, schema, filter, 'flat');
  return { items: outline.items, shownBelow: outline.shownBelow ?? {} };
}

/** [AGENT-22] What `get_task` answers for a task in the Trash, and for one gone. */
export const TASK_IN_TRASH_TEXT = 'That task is in the Trash: list_trash lists it, and restore_task brings it back.';
export const TASK_GONE_TEXT = 'That task is gone: it was deleted forever, or there is no task with that id.';
