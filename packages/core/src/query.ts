// Reading: property definitions, filter contexts and tasks_v queries.
import { builtinChips, type BuiltinChip } from './builtin-chips';
import {
  asPropId, asPropKey, compileFilter, DATE_GROUPS, fromColumn, quoteIdent, hasRawSql, isRecord, type PropId, YES_NO_FIELDS, INHERITABLE_FIELDS, type InheritableField, keyProblem, MATCH_ALL, ownColumn, parentColumn, STAMPED_FIELDS, tasksViewColumns, TEXT_STORED_FIELDS,
  type CompileContext, type DateField, type Filter, type FilterProperty, type InvertContext, type SchemaContext, type Status, type TaskRow, type TextStoredField, type YesNoField, type StampedField,
} from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { inChunks } from './chunks';
import { filterTime, type Clock, type TimeFormat } from './clock';
import { groupColumns, groupReader, sortReader, type ListGrouping, type SortValue } from './sort-values';
import { FIXED_FIELDS, writtenInstant } from './date-group';
import { CoreError, type CoreContext } from './context';
import { inheritedUnderOf } from './inherited-under';
import { parsedJson, unreadableText } from './json';
import { lifecycleOf, notDeleted, taskIs } from './lifecycle';
import { compareOrder } from './ordering';
import { inheritedFields, morningTime, readPBinding, timeFormat, weekStart, workdays, type PBinding } from './settings';
import type { Weekdays } from './repeat-rule';
import { tasksViewCtes } from './tasks-view';
import { ancestorsOf, inTreeOrder, walkDown } from './tree';
import { statusIs, statusOf } from './status';
import { groupBy } from './group-by';

export interface SelectOptionDef {
  id: string;
  label: string;
  color?: string;
}

/** A property definition: one shape, which filters (`FilterProperty`) and the projection (`PropertyColumn`) take as it is (R-07). */
export interface PropertyDef extends FilterProperty {
  name: string;
  options: SelectOptionDef[];
  default_value: unknown;
  show_as_chip: boolean;
  /** [PROP-17] Inherited by subtasks. */
  inherited: boolean;
  order_key: string;
  /** [DATA-12] Why its stored options or default value can't be read: they read as none (ADR 124 decision 7). */
  unreadable?: string;
}

/** A JSON column of `tasks_v`, which the projection builds itself (R-10). A stored column goes through `parsedJson`, which tolerates text that isn't JSON (ADR 124). */
const decodeJson = <T>(v: unknown, fallback: T): T => (typeof v === 'string' && v !== '' ? (JSON.parse(v) as T) : fallback);

/** The live properties readers see: for a key several share, the lowest id's ([DATA-39]). */
export async function loadProperties(ctx: CoreContext): Promise<PropertyDef[]> {
  return (await liveProperties(ctx)).shown;
}

/**
 * Every live property: the ones readers see, and [DATA-39]'s hidden twins (a key a lower id holds, until the
 * repair renames them): a value written to one by its id waits under that id for the repair (Q69).
 */
async function liveProperties(ctx: CoreContext): Promise<{ shown: PropertyDef[]; hidden: PropertyDef[] }> {
  const rows = await ctx.storage.query({
    sql: `SELECT * FROM property_def WHERE ${notDeleted()} ORDER BY order_key, id`,
    params: [],
  });
  // [DATA-39] Until maintenance() repairs it, a key several live rows share belongs to the lowest id,
  // so `tasks_v` never has two columns with one name and inherited values never mix.
  const owner = new Map<string, string>();
  for (const r of rows) {
    const [key, id] = [r.key as string, r.id as string];
    if (!owner.has(key) || id < (owner.get(key) as string)) owner.set(key, id);
  }
  const shown = (r: Row) => owner.get(r.key as string) === r.id;
  return { shown: rows.filter(shown).map(decodeProperty), hidden: rows.filter((r) => !shown(r)).map(decodeProperty) };
}

const isOption = (o: unknown): o is SelectOptionDef =>
  isRecord(o) && typeof o.id === 'string' && typeof o.label === 'string';
/**
 * [DATA-12] ADR 124 decision 7: a property's stored options as its readers can take them, or why not: text that
 * isn't JSON, or JSON that isn't a list of options. The property's reader and an import's check both ask it (B-04).
 */
export function readOptions(raw: string): { value: SelectOptionDef[] } | { problem: string } {
  const read = parsedJson(raw);
  return read && Array.isArray(read.value) && read.value.every(isOption) ? { value: read.value } : { problem: unreadableText('options', 'many') };
}

/** ADR 124 decision 7: options its readers can't take read as none, and the property says why; a default value that isn't JSON reads as none (nothing reads it yet, so nothing to mark). */
function decodeProperty(r: Row): PropertyDef {
  const stored = r.options;
  const options = typeof stored === 'string' && stored !== '' ? readOptions(stored) : { value: [] };
  const fallback = typeof r.default_value === 'string' && r.default_value !== '' ? parsedJson(r.default_value) : { value: null };
  const unreadable = 'problem' in options ? options.problem : null;
  return {
    id: asPropId(r.id as string),
    key: asPropKey(typeof r.key === 'string' ? r.key : ''), // none: flagged by its key's check ([PROP-22], B-04)
    name: typeof r.name === 'string' ? r.name : '',
    type: r.type as PropertyDef['type'],
    options: 'value' in options ? options.value : [],
    default_value: fallback?.value ?? null,
    show_as_chip: r.show_as_chip === 1,
    inherited: r.inherited === 1,
    order_key: r.order_key as string,
    ...(unreadable ? { unreadable } : {}),
  };
}

/** Everything needed to parse, format, compile and invert filters against current data. */
export interface Schema {
  /** The properties whose key is valid: the ones `tasks_v`, filters and the panes see. */
  properties: PropertyDef[];
  /** [PROP-22] Properties whose key breaks [DATA-26] (from before the rule, sync or import): kept out of `tasks_v`, shown in Settings to be renamed. */
  flagged: (PropertyDef & { problem: string })[];
  /** [DATA-39] Twins of a key a lower id holds, hidden from readers until the repair; a value set on one by id waits for it (Q69). */
  hidden: PropertyDef[];
  /** [DATA-31] Built-in fields inherited down a branch (properties carry their own flag). */
  inherited: readonly InheritableField[];
  /** [PROP-13] ADR 190: the built-in fields a row can show as a chip, each saying whether it is a default chip. */
  builtinChips: readonly BuiltinChip[];
  /** [PROP-23] Which property `P` sets, as stored; `propertyForP` reads it with `properties`. */
  pBinding: PBinding;
  /** [UI-98] Times shown 24- or 12-hour (`time_format`). */
  timeFormat: TimeFormat;
  /** [UI-106] The morning summary's time (`morning_time`, `HH:MM`). */
  morningTime: string;
  /** [DATA-62] The Workdays, Monday first: what a repeat's `workday` means. */
  workdays: Weekdays;
  filter: SchemaContext;
  compile: CompileContext;
  invert: InvertContext;
  /** [VIEW-17] Where a task stands, for views that follow a branch; deleted ones included. */
  taskState?: (id: string) => { state: TaskState; title: string };
}

/** [PROP-22] What Settings → Properties says beside a flagged property, before its key's problem. */
export const FLAGGED_KEY_TEXT = 'The app now uses this key; give it a new one';

/** [VIEW-17] `gone`: deleted forever, or no such task. */
export type TaskState = 'open' | 'done' | 'trash' | 'gone';

/**
 * [UI-53] OQ-21: whether a task is still live (open or done), not in the Trash or gone: a field typed in for it saves
 * only then; one whose task another device deleted drops its text (review F1 of be2359a). A schema made without task
 * states (a test's) can't tell, and says so as live.
 */
export const isLiveTask = (schema: Pick<Schema, 'taskState'>, id: string): boolean => {
  const state = schema.taskState?.(id).state;
  return state === undefined || state === 'open' || state === 'done';
};

/**
 * [DATA-39] [PROP-22] The properties the schema shows (the lowest id for a key, a valid key), and the flagged ones
 * apart: what every reader of "which properties exist" asks, `loadSchema` and a move's inherited values alike (R-73).
 */
export async function schemaProperties(ctx: CoreContext): Promise<Pick<Schema, 'properties' | 'flagged' | 'hidden'>> {
  // [PROP-22] Checked, not trusted: sync and import can store any key (ADR 069).
  const { shown, hidden } = await liveProperties(ctx);
  const checked = shown.map((p) => ({ p, problem: keyProblem(p.key) }));
  return {
    properties: checked.flatMap(({ p, problem }) => (problem ? [] : [p])),
    flagged: checked.flatMap(({ p, problem }) => (problem ? [{ ...p, problem }] : [])),
    hidden,
  };
}

/**
 * [FILT-22] [UI-100] The schema as of the clock's moment: what its filters read of the clock (`filterTime`) read again, the rest
 * as loaded. The minute's job takes it, so a filter naming now reads this minute without the schema being loaded again.
 */
export function schemaAt(schema: Schema, clock: Clock): Schema {
  const time = filterTime(clock);
  return { ...schema, compile: { ...schema.compile, ...time }, invert: { ...schema.invert, ...time } };
}

export async function loadSchema(ctx: CoreContext): Promise<Schema> {
  const { properties, flagged, hidden } = await schemaProperties(ctx);
  // One scan of every task row (R-09c): the states read every row; titles, ancestors and what each passes down the live ones.
  const rows = await ctx.storage.query<TaskScan>({ sql: `SELECT id, title, parent_id, status, isDeleted, purged_at, ${[...INHERITABLE_FIELDS, ...FIXED_GROUP_COLUMNS].join(', ')} FROM task`, params: [] });
  const live = rows.filter((t) => lifecycleOf(t) === 'live');
  const titleOf = new Map(live.map((t) => [t.id, storedTitle(t.title)]));
  const byTitle = groupBy(live, (t) => titleOf.get(t.id) ?? '', (t) => t.id);
  const filter: SchemaContext = {
    properties, // PropertyDef is a FilterProperty (R-07)
    tasks: { idsByTitle: (t) => byTitle.get(t) ?? [], titleOf: (id) => titleOf.get(id) },
  };
  const compile: CompileContext = { ...filter, weekStart: await weekStart(ctx), ...filterTime(ctx.clock) };
  const ancestors = ancestorsOf(live);
  const states = new Map(
    rows.map((t) => {
      const lifecycle = lifecycleOf(t);
      return [t.id, { title: storedTitle(t.title), state: (lifecycle !== 'live' ? lifecycle : statusOf(t.status)) as TaskState }];
    }),
  );
  const inherited = await inheritedFields(ctx);
  const passed = await inheritedUnderOf(ctx, { live, ancestors, inherited, properties }); // ADR 158
  return {
    properties, flagged, hidden, inherited, builtinChips: await builtinChips(ctx), pBinding: await readPBinding(ctx), timeFormat: await timeFormat(ctx), morningTime: await morningTime(ctx), workdays: await workdays(ctx), filter, compile, invert: { ...compile, ancestorIdsOf: (id) => ancestors.get(id), ...passed, instantIn: writtenInstant },
    taskState: (id) => states.get(id) ?? { state: 'gone', title: '' },
  };
}

/** [DATA-48] The fixed groups' columns beside their dates, so the planner passes an inherited date's instant down with it. */
const FIXED_GROUP_COLUMNS = FIXED_FIELDS.flatMap((f) => {
  const g = DATE_GROUPS[f];
  return [g.time, g.zone, g.at];
});

/** What `loadSchema` reads of each task row. */
type TaskScan = { id: string; title: SqlValue; parent_id: string | null; status: string | null; isDeleted: number | null; purged_at: string | null } & Record<InheritableField, SqlValue>;

/** Every live property in Settings order, flagged ones included ([PROP-22]): for what must be unique ([DATA-11]), a rename, and Settings. */
export const allProperties = (schema: Schema): (PropertyDef & { problem?: string })[] =>
  [...schema.properties, ...schema.flagged].sort(compareOrder);

/** Properties to look one up in: a schema, or a list of its properties (a row edit's, `P`'s). */
type PropertyList = { properties: readonly PropertyDef[]; flagged?: readonly PropertyDef[]; hidden?: readonly PropertyDef[] };

/**
 * The property with this key, or undefined: for a reader that tolerates one gone or renamed (R-136). `flagged`:
 * whether one whose key the app reserves counts ([PROP-22]); each caller says, as for `propertyByKey`.
 */
export const findPropertyByKey = <P extends { key: string } = PropertyDef>(list: { properties: readonly P[]; flagged?: readonly P[] }, key: string, o: { flagged: boolean }): P | undefined =>
  [...list.properties, ...(o.flagged ? list.flagged ?? [] : [])].find((x) => x.key === key); // any shape with a key (R-236: a view's chips' narrow one)

/**
 * The property with this id, or undefined (R-136): plain text is enough, so a cursor's or a pick's text resolves
 * to a property without a cast. `flagged` ([PROP-22]) and `hidden` ([DATA-39]'s twins, Q69) as `propertyById`.
 */
export const findProperty = (list: PropertyList, id: string, o: { flagged: boolean; hidden: boolean }): PropertyDef | undefined =>
  [...list.properties, ...(o.flagged ? list.flagged ?? [] : []), ...(o.hidden ? list.hidden ?? [] : [])].find((x) => x.id === id);

/**
 * The property with this key, for what a person types (a filter, quick entry, the agent's `props`; ADR
 * 125: a command on one definition takes its id). `flagged`: whether a property whose key the app now
 * reserves counts ([PROP-22]); each caller says. Throws when there is none.
 */
export const propertyByKey = (schema: Schema, key: string, o: { flagged: boolean }) => {
  const p = findPropertyByKey(schema, key, o);
  if (!p) throw new CoreError(`There’s no property "${key}".`);
  return p;
};

/**
 * The property with this id (ADR 125). `flagged`: whether one whose key the app reserves counts ([PROP-22]); `hidden`:
 * whether a [DATA-39] twin, hidden until the repair, counts (a value set on the property picked, Q69). Each caller says
 * when it differs from a definition's command, which takes either flagged but no hidden twin. Throws when there is none.
 */
export const propertyById = (schema: Schema, id: PropId, o: { flagged: boolean; hidden: boolean } = { flagged: true, hidden: false }) => {
  const p = findProperty(schema, id, o);
  if (!p) throw new CoreError('That property doesn’t exist.');
  return p;
};

/** The SQL prefix that brings tasks_v into scope. */
export const withTasksView = (ctx: CoreContext, schema: Schema) =>
  `WITH RECURSIVE ${tasksViewCtes(schema.properties, { inherited: schema.inherited, columns: ctx.storage.columns })}`;

/**
 * B-51: `tasks_v` holding only the tasks `ids`, each row as the whole projection gives it, built from their own branches:
 * its cost is theirs, not the account's. The ids go as one JSON parameter (`params`, bound before any other), so a long
 * list meets no limit on parameters.
 */
const withTasksViewOf = (ctx: CoreContext, schema: Schema, ids: readonly string[]): { sql: string; params: SqlValue[] } => ({
  sql: `WITH RECURSIVE ${tasksViewCtes(schema.properties, { inherited: schema.inherited, columns: ctx.storage.columns, forIds: true })}`,
  params: [JSON.stringify(ids)],
});

/**
 * The live tasks among `ids` (those of them still live), decoded as every reader decodes them: `tasks_v` built for them
 * alone (`withTasksViewOf` holds only those ids), one query per `IN_CHUNK`, no walk below them (B-85, B-99; R-420: the one
 * reader of tasks by id that needs neither their order nor their open subtasks; `queryTasks` with `ids` gives both).
 */
export const decodedTasksOf = (ctx: CoreContext, schema: Schema, ids: readonly string[]): Promise<DecodedTask[]> =>
  inChunks(ids, async (chunk) => {
    const view = withTasksViewOf(ctx, schema, chunk);
    const rows = await ctx.storage.query({ sql: `${view.sql} SELECT * FROM tasks_v`, params: view.params });
    return rows.map((r) => decodeTaskRow(r, schema));
  });

/** `tasks_v` for a read, its parameters, and the condition (with its own) that keeps only the tasks read. */
export interface TasksViewRead {
  sql: string;
  params: SqlValue[];
  only: string;
  onlyParams: SqlValue[];
}

/**
 * B-51: `tasks_v` for reading the tasks `ids` (every task when none) through `filter`. Built for those tasks alone
 * (`withTasksViewOf`) unless the filter holds raw SQL ([FILT-18]), which may read `tasks_v` as a table and must find
 * every task there; then the whole projection, kept to `ids` by `only`.
 */
export function tasksViewFor(ctx: CoreContext, schema: Schema, filter: Filter, ids?: readonly string[]): TasksViewRead {
  if (ids && !hasRawSql(filter)) return { ...withTasksViewOf(ctx, schema, ids), only: '', onlyParams: [] };
  return { sql: withTasksView(ctx, schema), params: [], only: idsIn(ids), onlyParams: [...(ids ?? [])] };
}

/**
 * R-162: a `tasks_v` row as core decodes it, its built-in columns typed once here, so no reader casts them: each
 * stored as text (`TEXT_STORED_FIELDS`) is text or null, the title and the stamped times (`STAMPED_FIELDS`) text; a property's value stays `unknown`, by its key.
 * What is stored is read tolerantly (lesson 6): text that isn't text reads as none.
 */
export type DecodedTask = TaskRow & Record<TextStoredField, string | null> & Record<StampedField, string> & {
  title: string;
  tags: readonly string[];
  open_descendant_count?: number;
} & Record<YesNoField, boolean>;

/** A stored text, or null when what is stored isn't text. */
export const textOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** A task's stored title as every reader reads it: text, or '' for anything else (synced and imported rows hold anything, lesson 6; R-219). */
export const storedTitle = (title: unknown): string => textOrNull(title) ?? '';

/** R-162: the built-ins stored as text, read as text or none; the title and the stamped times, which every task has, as text. */
function decodedText(row: Row): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const c of TEXT_STORED_FIELDS) out[c] = textOrNull(row[c]);
  out.title = storedTitle(row.title);
  for (const c of STAMPED_FIELDS) out[c] = textOrNull(row[c]) ?? '';
  return out;
}

export function decodeTaskRow(row: Row, schema: Schema): DecodedTask {
  const out: Record<string, unknown> = { ...row };
  Object.assign(out, decodedText(row));
  out.status = statusOf(row.status); // tasks_v has read it already (ADR 113); the type follows
  // The JSON columns are filter's list of them (tags, ancestors, each multi-select's value and own value; R-67).
  for (const c of tasksViewColumns(schema.filter).json) {
    if (c === 'ancestor_ids') out[c] = row[c] === null ? undefined : decodeJson<string[]>(row[c], []);
    else out[c] = decodeJson<string[] | null>(row[c], c === 'tags' ? [] : null);
  }
  const tags: unknown = out.tags;
  out.tags = Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
  // [PROP-21] [DATA-31] Every yes/no is true or false (never empty); its own value true, false or not set (ADR 071, R-10).
  for (const f of [...YES_NO_FIELDS, ...schema.properties.filter((p) => p.type === 'boolean').map((p) => p.key)]) {
    if (f in row) out[f] = row[f] === 1;
    const own = row[ownColumn(f)];
    if (ownColumn(f) in row) out[ownColumn(f)] = own === null || own === undefined ? null : own === 1;
    if (parentColumn(f) in row) out[parentColumn(f)] = row[parentColumn(f)] === 1; // [UI-44] ADR 151
  }
  return out as DecodedTask;
}

export interface TaskQuery {
  filter?: Filter;
  /** Restrict to these task ids. */
  ids?: readonly string[];
}



/** ` AND id IN (…)` for a query restricted to these ids (none: no restriction; an empty list: nothing). */
const idsIn = (ids: readonly string[] | undefined): string => (ids ? ` AND id IN (${ids.map(() => '?').join(', ') || 'NULL'})` : '');

/**
 * [UI-10] [TREE-11] `open_below(root, id)`: the live open tasks below each root (`roots`, a condition on `task`), at
 * every level, walked on the raw table (cheaper than rebuilding tasks_v); UNION (not ALL) stops on a parent cycle
 * not yet repaired. The count on each row and what completing a task asks about read this one walk (R-61).
 */
export const openBelowCte = (roots: string): string =>
  `${walkDown('below', `SELECT id AS root, id FROM task WHERE ${roots}`, taskIs('live', 'c'))},
  open_below AS (SELECT below.root AS root, below.id AS id FROM below JOIN task t ON t.id = below.id WHERE below.id <> below.root AND ${statusIs('open', 't')})`;

/**
 * Tasks matching a filter, as decoded tasks_v rows, in sibling order. Each also carries
 * `open_descendant_count`: open tasks below it at every level ([UI-10]).
 */
export async function queryTasks(ctx: CoreContext, schema: Schema, q: TaskQuery = {}): Promise<DecodedTask[]> {
  const compiled = compileFilter(q.filter ?? MATCH_ALL, schema.compile);
  const view = tasksViewFor(ctx, schema, q.filter ?? MATCH_ALL, q.ids);
  const rows = await ctx.storage.query({
    sql: `${view.sql} SELECT * FROM tasks_v WHERE ${compiled.sql}${view.only} ORDER BY order_key, id`,
    params: [...view.params, ...compiled.params, ...view.onlyParams],
  });
  const counts = await ctx.storage.query<{ id: string; n: number }>({
    sql: `WITH RECURSIVE ${openBelowCte(`${taskIs('live')}${idsIn(q.ids)}`)} SELECT root AS id, count(*) AS n FROM open_below GROUP BY root`,
    params: [...(q.ids ?? [])],
  });
  const open = new Map(counts.map((c) => [c.id, Number(c.n)]));
  return rows.map((r) => ({ ...decodeTaskRow(r, schema), open_descendant_count: open.get(r.id as string) ?? 0 }));
}

/**
 * [CMD-31] The palette's quick find: every task outside the Trash, by title. No cap, so any task can
 * match (measured on Evolu, 20,000 tasks: 13.9 ms, against 11.7 ms with the old cap of 5,000).
 */
export const paletteTasks = async (ctx: CoreContext): Promise<{ id: string; title: string }[]> =>
  (await ctx.storage.query<{ id: string; title: SqlValue }>({ sql: `SELECT id, title FROM task WHERE ${taskIs('live')} ORDER BY title`, params: [] }))
    .map((r) => ({ id: r.id, title: storedTitle(r.title) }));

/**
 * [CMD-11] Move to…'s tasks: every open task, by id and title, in the outline's order: each followed by its open subtasks,
 * siblings by (`order_key`, id), the walk going through done tasks without listing them, so a subtask of a done task
 * stands where that task is (R-330, Q112: `order_key` orders only siblings). Four columns, not decoded rows: at 10,000
 * tasks a few ms against `queryTasks`' 310 ms (in Node; 565–740 ms of the main thread in Chromium 4 times slower, ADR 186).
 */
export async function openTaskTitles(ctx: CoreContext): Promise<{ id: string; title: string }[]> {
  const rows = await ctx.storage.query<{ id: string; title: SqlValue; parent_id: string | null; order_key: string; open: number }>({
    sql: `SELECT id, title, parent_id, order_key, ${statusIs('open')} AS open FROM task WHERE ${taskIs('live')}`, params: [],
  });
  return inTreeOrder(rows, () => compareOrder).filter(({ row }) => row.open).map(({ row }) => ({ id: row.id, title: storedTitle(row.title) }));
}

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
  ctx: CoreContext, schema: Schema, filter: Filter, o: { grouping?: ListGrouping | undefined; sortFields?: readonly string[]; kept?: readonly string[]; owned?: readonly DateField[] } = {},
): Promise<(OutlineRow & { matched: boolean; group_value?: string | null; sort_values: SortValue[]; owned: boolean[] })[]> {
  const { grouping, sortFields = [], kept = [], owned = [] } = o;
  // [VIEW-20] D116: whether each of `owned` is the task's own (not inherited), for the "At a time" section.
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

export async function getTask(ctx: CoreContext, schema: Schema, id: string): Promise<DecodedTask | undefined> {
  const [row] = await queryTasks(ctx, schema, { ids: [id] });
  return row;
}

/**
 * Every live task below any of `ids`, each once: one walk for all of them (`IN_CHUNK` roots a query), not one per id
 * (review F2 of acd753d: Move to… on many selected tasks walked once per task). A root below another root is listed.
 */
export async function descendantsOfAll(ctx: CoreContext, ids: readonly string[]): Promise<string[]> {
  const rows = await inChunks(ids, (chunk, marks) => ctx.storage.query<{ id: string }>({
    sql: `WITH RECURSIVE ${walkDown('sub', `SELECT id AS root, id FROM task WHERE id IN (${marks})`, taskIs('live', 'c'))}
          SELECT DISTINCT id FROM sub WHERE id <> root`,
    params: chunk,
  }));
  return [...new Set(rows.map((r) => r.id))];
}

/** Ids of a task's live descendants (not including the task), cycle-safe. */
export async function descendantIds(ctx: CoreContext, id: string): Promise<string[]> {
  const rows = (await ctx.storage.query({
    sql: `WITH RECURSIVE ${walkDown('sub', 'SELECT id AS root, id FROM task WHERE id = ?', taskIs('live', 'c'))}
          SELECT id FROM sub WHERE id <> root`,
    params: [id],
  })) as { id: string }[];
  return rows.map((r) => r.id);
}
