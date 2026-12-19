// ADR 250 decision 13: a task as the person reads it in the app, composed once from the owners the detail pane reads
// (principle 2: the agent calls the app's owners), for the agent's `get_task` ([AGENT-22]). The pane's words (its
// dates' text, the Repeat row's sentences) stay the app's and ui's; this is the data under them.
import {
  DATE_FIELDS,
  FLAG_FIELDS,
  type DateField,
  type FlagField,
  type IsoDate,
  type TaskKind,
} from '@cinnabar/filter';
import type { Clock } from './clock';
import type { CoreContext } from './context';
import { taskIs } from './lifecycle';
import { inheritedFrom, ownValues, parentFlags } from './own-values';
import {
  decodedTasksOf,
  getTask,
  queryTasks,
  textOrNull,
  type DecodedTask,
  type PropertyDef,
  type Schema,
} from './query';
import { formatRepeat } from './repeat-phrase';
import { repeatAsRead } from './repeat-shown';
import { seriesOccurrence, subjectOfView } from './series-state';
import { shownDate, type ShownDate, type ShownField } from './shown-date';
import { statusIs } from './status';
import { taskAddress } from './task-address';
import { storedDateSql } from './tasks-view';
import { formatValue } from './values';
import { oneLineName } from './one-line';
import { ownOccurrenceSql } from './done-copy-read';

/** [DATA-68] A signer's label as stored, on one line: an older version may have stored one otherwise. */
const signedBy = <T>(label: T): T | string => (typeof label === 'string' ? oneLineName(label) : label);

/** Another task a task names (its parent, a value's source, its series): its id, and its title where it is live. */
interface TaskRef {
  id: string;
  title: string | null;
}

/** [AGENT-22] A date as the task shows it in the clock's zone: its day and time there, where a fixed time was set showing another wall clock, and where an inherited one comes from. */
interface DateAsRead {
  date: IsoDate;
  time: string | null;
  setIn?: { zone: string; date: IsoDate; time: string };
  from?: TaskRef;
}

/** [UI-44] [AGENT-22] ADR 151: a flag as read: its value, the task's own setting (null: it follows its parent), what following the parent gives, and where an inherited value comes from (ids). */
export interface FlagRead {
  value: boolean;
  own: boolean | null;
  parent: { value: boolean; from?: string };
  from?: string;
}

/** [UI-44] [AGENT-22] Each flag of a task (a decoded `tasks_v` row) as read: the pane's and the agent's one reading. */
export function flagsAsRead(
  t: DecodedTask,
  schema: Pick<Schema, 'properties' | 'workdays'>,
): Record<FlagField, FlagRead> {
  const own = ownValues(t, schema);
  const { fields: sources } = inheritedFrom(t, schema);
  const parents = parentFlags(t);
  return Object.fromEntries(
    FLAG_FIELDS.map((f) => {
      const from = sources[f];
      return [f, { value: t[f] === true, own: own[f] ?? null, parent: parents[f], ...(from ? { from } : {}) }];
    }),
  ) as Record<FlagField, FlagRead>;
}

/** [UI-44] [AGENT-22] The task each inherited date of a task comes from, by id (a date it holds itself, or has none of, is absent). */
export function dateSources(t: DecodedTask, schema: Pick<Schema, 'properties'>): Partial<Record<DateField, string>> {
  const { fields } = inheritedFrom(t, schema);
  return Object.fromEntries(DATE_FIELDS.flatMap((f) => (fields[f] ? [[f, fields[f]]] : [])));
}

/** [AGENT-22] A select's option as read: its id and label (null for an option the property doesn't have). */
interface OptionRead {
  id: string;
  label: string | null;
}

/** [AGENT-22] A property's value on a task as read: as stored but a select's options by id and label, and a date property's as its date and time; the chip's words. */
export interface PropertyRead {
  key: string;
  name: string;
  type: PropertyDef['type'];
  value: unknown;
  text: string | null;
  setIn?: DateAsRead['setIn'];
  from?: TaskRef;
}

/** [AGENT-22] A task's repeat as read: the canonical phrase (null when it can't be read), its state, and while open the date completing it would move to. */
interface RepeatRead {
  phrase: string | null;
  state: 'moves' | 'last' | 'inert' | 'unreadable';
  done: boolean;
  next?: IsoDate;
  /** [AGENT-38] The occurrence a completion or a skip is for, while open: what `complete_task` and `skip_occurrence` name. */
  occurrence?: IsoDate;
}

/** [AGENT-22] A task as the person reads it. */
export interface TaskAsRead {
  id: string;
  title: string;
  notes: string | null;
  /** [AGENT-23] The notes' digest, which `update_task` echoes as the notes it read (`notesDigest`). */
  notesDigest: string;
  status: 'open' | 'done';
  /** [DATA-69] What it is: a task, or a reminder (whose completion is its dismissal, ADR 260). */
  kind: TaskKind;
  /** When it was completed; null while open. */
  completed: string | null;
  /** When it was made and last changed, and by which device or agent ([DATA-09], [AGENT-06]). */
  created: { at: string; by: string | null };
  updated: { at: string; by: string | null };
  /** The task it shows under ([TREE-08]: none for a task whose parent isn't live, or in a cycle). */
  parent: TaskRef | null;
  dates: Record<DateField, DateAsRead | null>;
  flags: Record<
    FlagField,
    Omit<FlagRead, 'from' | 'parent'> & { parent: { value: boolean; from?: TaskRef }; from?: TaskRef }
  >;
  tags: readonly string[];
  /** Each property it has a value for (a yes/no's no is none, as its chip), in the schema's order. */
  properties: PropertyRead[];
  repeat: RepeatRead | null;
  /** [DATA-57] A done occurrence's series. */
  occurrenceOf: TaskRef | null;
  /** [AGENT-49] [UI-124] Its address in the Mac and iOS apps, `cinnabar://task/<id>` (the agent adds the web app's where told it). */
  address: { app: string };
}

/** [AGENT-48] [UI-10] ADR 262: of the tasks below a task at every level, how many are done, of all that count. */
export interface Progress {
  done: number;
  total: number;
}

/**
 * [AGENT-48] [UI-10] A task's progress from its counts below (`queryTasks` reads them; none read as 0): the agent's
 * `progress` and a parent's progress chip, one sum.
 */
export const progressOf = (
  t: Partial<Pick<DecodedTask, 'done_descendant_count' | 'open_descendant_count'>>,
): Progress => {
  const done = t.done_descendant_count ?? 0;
  return { done, total: done + (t.open_descendant_count ?? 0) };
};

const refOf = (schema: Schema, id: string): TaskRef => ({ id, title: schema.filter.tasks?.titleOf(id) ?? null });

/** [DATA-48] [UI-98] A shown date as read, with the source of an inherited one. */
const dateRead = (shown: ShownDate | null, from: TaskRef | undefined): DateAsRead | null =>
  shown && {
    date: shown.day,
    time: shown.time,
    ...(shown.elsewhere
      ? { setIn: { zone: shown.elsewhere.zone, date: shown.elsewhere.day, time: shown.elsewhere.time } }
      : {}),
    ...(from ? { from } : {}),
  };

const optionRead = (p: PropertyDef, id: unknown): OptionRead | null =>
  typeof id === 'string' ? { id, label: p.options.find((o) => o.id === id)?.label ?? null } : null;

/** [AGENT-22] [UI-75] A property's value on a task as read, or null where it has none (the chip's rule). */
function propertyRead(
  t: DecodedTask,
  p: PropertyDef,
  o: { schema: Schema; clock: Clock; from: string | undefined },
): PropertyRead | null {
  const { clock } = o;
  const source = o.from ? { from: refOf(o.schema, o.from) } : {};
  const base = { key: p.key, name: p.name, type: p.type };
  if (p.type === 'date') {
    const shown = dateRead(shownDate(t, { property: p.key } satisfies ShownField, clock.timeZone), undefined);
    if (!shown) return null;
    const text = shown.time === null ? shown.date : `${shown.date} ${shown.time}`;
    return {
      ...base,
      value: { date: shown.date, time: shown.time },
      text,
      ...(shown.setIn ? { setIn: shown.setIn } : {}),
      ...source,
    };
  }
  const v = t[p.key];
  const text = formatValue(p, v, 'chip');
  if (text === null) return null;
  const value =
    p.type === 'select'
      ? optionRead(p, v)
      : p.type === 'multi_select' && Array.isArray(v)
        ? v.flatMap((id) => optionRead(p, id) ?? [])
        : v;
  return { ...base, value, text, ...source };
}

/** [AGENT-22] A task's repeat as read, and a done occurrence's series. */
function repeatOf(t: DecodedTask, schema: Schema, clock: Clock): Pick<TaskAsRead, 'repeat' | 'occurrenceOf'> {
  const read = repeatAsRead(t, clock);
  if (read.kind === 'occurrence') return { repeat: null, occurrenceOf: refOf(schema, read.series) };
  if (read.kind === 'none') return { repeat: null, occurrenceOf: null };
  if (read.kind === 'unreadable')
    return { repeat: { phrase: null, state: 'unreadable', done: read.done }, occurrenceOf: null };
  const phrase = formatRepeat(read.repeat, schema.workdays);
  const occurrence = seriesOccurrence(subjectOfView(t));
  return {
    repeat: {
      phrase,
      state: read.kind,
      done: read.done,
      ...(read.kind === 'moves' && !read.done ? { next: read.next } : {}),
      ...(occurrence === null ? {} : { occurrence }),
    },
    occurrenceOf: null,
  };
}

/**
 * [AGENT-22] A task (a decoded `tasks_v` row) as the person reads it, its dates shown in the clock's zone and its repeat as
 * of the clock's today (the agent's clock is the home time zone's, [AGENT-15]); other tasks named by id and, where the
 * schema knows them, title.
 */
export function taskAsRead(t: DecodedTask, schema: Schema, clock: Clock): TaskAsRead {
  const sources = dateSources(t, schema);
  const { props } = inheritedFrom(t, schema);
  const parentId = t.ancestor_ids?.[0];
  const ref = (id: string | undefined) => (id === undefined ? {} : { from: refOf(schema, id) });
  const flags = flagsAsRead(t, schema);
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    notesDigest: notesDigest(t.notes),
    status: t.status,
    kind: t.kind,
    completed: t.completed_at,
    created: { at: t.created_at, by: signedBy(t.created_by) },
    updated: { at: t.updated_at, by: signedBy(t.updated_by) },
    parent: parentId === undefined ? null : refOf(schema, parentId),
    dates: Object.fromEntries(
      DATE_FIELDS.map((f) => {
        const from = sources[f];
        return [f, dateRead(shownDate(t, f, clock.timeZone), from === undefined ? undefined : refOf(schema, from))];
      }),
    ) as Record<DateField, DateAsRead | null>,
    flags: Object.fromEntries(
      FLAG_FIELDS.map((f) => {
        const { value, own, parent, from } = flags[f];
        return [f, { value, own, parent: { value: parent.value, ...ref(parent.from) }, ...ref(from) }];
      }),
    ) as TaskAsRead['flags'],
    tags: [...t.tags],
    properties: schema.properties.flatMap((p) => propertyRead(t, p, { schema, clock, from: props[p.key] }) ?? []),
    ...repeatOf(t, schema, clock),
    address: { app: taskAddress(t.id) },
  };
}

/**
 * [AGENT-23] A digest of a task's notes, FNV-1a 64 over their UTF-16 code units, as hex: what a stale-edit check compares
 * the notes by (a change detector, not a security check), so the agent echoes 16 characters, not the text. No notes and
 * empty notes digest alike, as both read as none.
 */
export function notesDigest(notes: string | null): string {
  const text = notes ?? '';
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) h = ((h ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h.toString(16).padStart(16, '0');
}

/** [AGENT-22] How many of a series' done occurrences `get_task` lists, the newest first. */
export const RECENT_OCCURRENCES = 10;

/** [AGENT-22] [AGENT-48] An open subtask as listed under its task: its id, title, how many tasks are open below it and its progress ([UI-10]). */
interface SubtaskRead {
  id: string;
  title: string;
  openBelow: number;
  progress: Progress;
}

/** [AGENT-22] [DATA-57] A done occurrence of a series as listed: its id, the date it was for, and when it was completed. */
interface OccurrenceRead {
  id: string;
  date: IsoDate | null;
  completed: string | null;
}

/** A task read: the task with its open subtasks and its series' last done occurrences; or where it is when it isn't live. */
type TaskRead =
  | {
      kind: 'task';
      /** [AGENT-48] With its progress, read with it by `queryTasks`. */
      task: TaskAsRead & { progress: Progress };
      openSubtasks: SubtaskRead[];
      recentOccurrences: OccurrenceRead[];
    }
  | { kind: NotLive };

/** [AGENT-22] [UI-10] A task's open live children, in sibling order (`order_key`, id), each with its open count and progress below. */
async function openSubtasksOf(ctx: CoreContext, schema: Schema, id: string): Promise<SubtaskRead[]> {
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task WHERE parent_id = ? AND ${taskIs('live')} AND ${statusIs('open')}`,
    params: [id],
  });
  const tasks = await queryTasks(ctx, schema, { ids: rows.map((r) => r.id) });
  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    openBelow: t.open_descendant_count ?? 0,
    progress: progressOf(t),
  }));
}

/**
 * [AGENT-22] [DATA-57] A series' last `limit` done occurrences, the newest date first: its own done copies (a subtask's
 * copy names the subtask in `copy_of`), live, read as `tasks_v` reads them; a reopened copy (open) isn't one. Read for any
 * task, so a series whose repeat was removed or has ended still lists them.
 */
async function seriesOccurrences(
  ctx: CoreContext,
  schema: Schema,
  id: string,
  limit: number,
): Promise<OccurrenceRead[]> {
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task WHERE ${ownOccurrenceSql()} AND repeat_of = ?
          AND ${taskIs('live')} AND ${statusIs('done')}
          ORDER BY ${storedDateSql('repeat_date', 'task')} DESC, id LIMIT ?`,
    params: [id, limit],
  });
  const byId = new Map(
    (
      await decodedTasksOf(
        ctx,
        schema,
        rows.map((r) => r.id),
      )
    ).map((t) => [t.id, t]),
  );
  return rows.flatMap((r) => {
    const t = byId.get(r.id);
    return t ? [{ id: t.id, date: textOrNull(t.repeat_date), completed: t.completed_at }] : [];
  });
}

/** [UI-110] [UI-124] Where a task that isn't live is: in the Trash, or gone (deleted for good, or not synced here yet). */
export type NotLive = 'trash' | 'gone';

/**
 * [UI-110] [UI-124] What opening a task from outside the list (a link, a reminder's click) says of one that isn't live:
 * one pair of sentences for every way in (ADR 239).
 */
export const NOT_LIVE_WORDS: Readonly<Record<NotLive, string>> = {
  trash: 'That task is in the Trash',
  gone: 'That task isn’t on this device: deleted for good, or not synced here yet',
};

/**
 * [AGENT-22] [UI-110] [UI-124] Where a task is: live (open or done, a done copy too), read with its counts below; in the Trash;
 * or gone (deleted forever, or no task of this id here), read from its row, not the schema's last list. `get_task`,
 * opening a task's address and a reminder's click read it so.
 */
export async function readTaskWhere(
  ctx: CoreContext,
  schema: Schema,
  id: string,
): Promise<{ kind: 'task'; task: DecodedTask } | { kind: NotLive }> {
  const task = await getTask(ctx, schema, id);
  if (task) return { kind: 'task', task };
  const trashed = await ctx.storage.query({
    sql: `SELECT 1 FROM task WHERE id = ? AND ${taskIs('trash')}`,
    params: [id],
  });
  return { kind: trashed.length ? 'trash' : 'gone' };
}

/**
 * [AGENT-22] The agent's `get_task`: a task as read, with its open subtasks and its series' last done occurrences, its
 * dates and repeat as of `ctx.clock` (the agent's is the home zone's); for a task not live, whether it is in the Trash
 * or gone (`readTaskWhere`).
 */
export async function readTaskAsRead(ctx: CoreContext, schema: Schema, id: string): Promise<TaskRead> {
  const where = await readTaskWhere(ctx, schema, id);
  if (where.kind !== 'task') return where;
  const t = where.task;
  const [openSubtasks, recentOccurrences] = await Promise.all([
    openSubtasksOf(ctx, schema, id),
    seriesOccurrences(ctx, schema, id, RECENT_OCCURRENCES),
  ]);
  const task = { ...taskAsRead(t, schema, ctx.clock), progress: progressOf(t) };
  return { kind: 'task', task, openSubtasks, recentOccurrences };
}
