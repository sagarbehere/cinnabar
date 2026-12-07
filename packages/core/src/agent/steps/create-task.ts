// [AGENT-10] ADR 250 decision 4: `create_task`. Each date (with its time) and the repeat come as a phrase for that field,
// read by the reader the app has for it: a date by its picker's (`parseDateTimeInput`: "fri 5pm"), the repeat by quick
// entry's (`readRepeatPhrase`), a property's value by its editor's (`parseValue`: a select by its option's label), so a
// title is never read for fields. Or one whole quick-entry `line`, read as the entry row reads it. Either way the answer
// says what was read, field by field (`newTaskRead`), and a `dry_run` reads without writing.
import { DATE_FIELDS, DATE_GROUPS, type DateField } from '@cinnabar/filter';
import type { AgentStep, NewTaskRead } from '../../commands/describe-step';
import type { CoreContext } from '../../context';
import { parseDateTimeInput } from '../../dates';
import type { Position } from '../../ordering';
import { createTask } from '../../operations/tasks';
import { propertyByKey, type Schema } from '../../query';
import { parseQuickEntry, quickTaskFields } from '../../quick-entry';
import { readRepeatPhrase } from '../../quick-repeat';
import { weekStart } from '../../settings';
import type { Tx } from '../../tx';
import type { CreateTask } from '../../typed-tasks';
import { formatValue, parseValue } from '../../values';
import { getView, loadViews } from '../../views';
import { liveTaskOrNull } from '../../live-tasks';
import { refused, type StepRefusal } from '../checks';

/** [AGENT-10] `create_task`'s input, as its schema takes it: a title with fields, or a quick-entry line. */
export interface CreateTaskInput {
  title?: string | undefined;
  line?: string | undefined;
  notes?: string | undefined;
  /** Each a phrase for that date, its time with it ("fri 5pm"). */
  do_date?: string | undefined;
  due_date?: string | undefined;
  deadline?: string | undefined;
  /** A repeat phrase ("every week", "every mon 9am"). */
  repeat?: string | undefined;
  inbox?: boolean | undefined;
  someday?: boolean | undefined;
  tags?: readonly string[] | undefined;
  /** By key: a value as the property's editor reads it, a select's option by its label; a multi-select's as a list. */
  props?: Readonly<Record<string, string | readonly string[]>> | undefined;
  parent_id?: string | undefined;
  view_id?: string | undefined;
  /** Where among its siblings: after or before one, by id. */
  after?: string | undefined;
  before?: string | undefined;
}

/** What a call may give beside a line: where the task goes. Every other field is the line's own to hold. */
const BESIDE_A_LINE: ReadonlySet<string> = new Set(['line', 'parent_id', 'view_id', 'after', 'before']);

/** [AGENT-10] A date's phrase as its picker reads it, with its time: its fields, or why it can't be read. */
function readDate(field: DateField, phrase: string, today: string, start: number): Record<string, string> | string {
  const typed = parseDateTimeInput(phrase, today, start);
  if (!typed) return `“${phrase}” isn’t a date for ${field}.`;
  if (!typed.dated) return `“${phrase}” names no day for ${field}: give one with the time, as “today ${phrase}”.`;
  return { [field]: typed.date, ...(typed.time === null ? {} : { [DATE_GROUPS[field].time]: typed.time }) };
}

/** [AGENT-10] [PROP-20] A property's value as its editor reads it: a select by its option's label, each of a list alike. */
function readProp(schema: Schema, key: string, value: string | readonly string[], zone: string): unknown {
  const p = propertyByKey(schema, key, { flagged: false });
  if (typeof value !== 'string') {
    const ids = value.map((v) => parseValue({ type: 'select', options: p.options ?? [] }, v));
    return p.type === 'multi_select' && ids.every((id) => id !== undefined) ? ids : undefined;
  }
  return parseValue(p, value, zone);
}

/** [AGENT-10] A title and its fields, each read by its own reader; or the first that can't be read. */
async function readFields(ctx: CoreContext, schema: Schema, input: CreateTaskInput): Promise<CreateTask | StepRefusal> {
  const today = ctx.clock.today();
  const start = await weekStart(ctx);
  const task: CreateTask = { title: input.title ?? '' };
  for (const field of DATE_FIELDS) {
    const phrase = input[field];
    if (phrase === undefined) continue;
    const read = readDate(field, phrase, today, start);
    if (typeof read === 'string') return refused('input', read);
    Object.assign(task, read);
  }
  if (input.repeat !== undefined) {
    const repeat = readRepeatPhrase(input.repeat, { today, weekStart: start });
    if (!repeat) return refused('input', `“${input.repeat}” isn’t a repeat: try “every week” or “every mon 9am”.`);
    task.repeat = repeat;
  }
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.props ?? {})) {
    const read = readProp(schema, key, value, ctx.clock.timeZone);
    if (read === undefined) return refused('input', `“${String(value)}” isn’t a value ${key} can hold.`);
    props[key] = read;
  }
  return {
    ...task,
    ...(input.notes === undefined ? {} : { notes: input.notes }),
    ...(input.inbox === undefined ? {} : { inbox: input.inbox }),
    ...(input.someday === undefined ? {} : { someday: input.someday }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(Object.keys(props).length ? { props } : {}),
  };
}

/**
 * [AGENT-10] What the call creates: its title and fields read (or its line, as the entry row reads it), with where it
 * goes; or a refusal naming what can't be read, nothing written.
 */
export async function readNewTask(
  ctx: CoreContext,
  schema: Schema,
  input: CreateTaskInput,
): Promise<CreateTask | StepRefusal> {
  if ((input.line === undefined) === (input.title === undefined))
    return refused('input', 'Give create_task a title (with its fields) or a line, one of them.');
  if (input.line !== undefined && Object.entries(input).some(([f, v]) => v !== undefined && !BESIDE_A_LINE.has(f)))
    return refused('input', 'A line holds its fields itself: give its other fields in the line, or a title instead.');
  if (input.after !== undefined && input.before !== undefined)
    return refused('input', 'Give after or before, one of them.');
  let task: CreateTask | StepRefusal;
  if (input.line !== undefined) {
    const entry = parseQuickEntry(input.line, {
      properties: schema.properties,
      today: ctx.clock.today(),
      weekStart: await weekStart(ctx),
    });
    // [CMD-36] a line whose every word was read as a field leaves no title: quick entry makes nothing of it
    if (!entry.title)
      return refused('input', 'The line leaves no title once its fields are read: put the title in it.');
    task = { title: entry.title, ...quickTaskFields(entry.values) };
  } else task = await readFields(ctx, schema, input);
  if ('kind' in task) return task;
  const place = await placeProblem(ctx, input);
  if (place !== null) return refused('input', place);
  const position: Position | undefined =
    input.after !== undefined
      ? { after: input.after }
      : input.before !== undefined
        ? { before: input.before }
        : undefined;
  return {
    ...task,
    ...(input.parent_id === undefined ? {} : { parentId: input.parent_id }),
    ...(input.view_id === undefined ? {} : { viewId: input.view_id }),
    ...(position ? { position } : {}),
  };
}

/**
 * [AGENT-10] Where the call puts the task, each checked as it is read, so a dry run refuses what the call would: a view
 * no live view has, a parent or a sibling no live task is. Null when each is there.
 */
async function placeProblem(ctx: CoreContext, input: CreateTaskInput): Promise<string | null> {
  if (input.view_id !== undefined && !(await loadViews(ctx)).some((v) => v.id === input.view_id))
    return `There is no view ${input.view_id}: list_views gives each one’s id.`;
  for (const field of ['parent_id', 'after', 'before'] as const) {
    const id = input[field];
    if (id !== undefined && !(await liveTaskOrNull(ctx, id)))
      return `There is no task ${id} (for ${field}) outside the Trash.`;
  }
  return null;
}

/**
 * [AGENT-10] What was read, as the answer says it, in the person's terms: the title, and each field as the task will be
 * made from it, a property's value as its editor shows it (a select's option by its label).
 */
export function newTaskRead(task: CreateTask, schema: Schema): NewTaskRead {
  const { title, parentId, viewId, props, repeat, ...fields } = task;
  const shown = Object.entries(props ?? {}).map(([key, v]) => [
    key,
    formatValue(propertyByKey(schema, key, { flagged: false }), v, 'edit'),
  ]);
  return {
    title,
    fields: {
      ...fields,
      ...(shown.length ? { props: Object.fromEntries(shown) } : {}),
      // as it was read: its phrase, the time at its end with it
      ...(repeat ? { repeat: repeat.time === null ? repeat.phrase : `${repeat.phrase} ${repeat.time}` } : {}),
      ...(parentId === undefined ? {} : { parent_id: parentId }),
      ...(viewId === undefined ? {} : { view_id: viewId }),
    },
  };
}

/** [AGENT-10] [AGENT-24] `create_task`'s step: the task read, made as the app's entry row makes it, in the app's words. */
export async function createTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: CreateTaskInput,
): Promise<AgentStep | StepRefusal> {
  const task = await readNewTask(ctx, schema, input);
  if ('kind' in task) return task;
  const view = task.viewId === undefined ? undefined : await getView(ctx, task.viewId);
  const made = await createTask(tx, ctx, schema, task);
  return {
    kind: 'created',
    id: made.id,
    title: task.title,
    inboxInstead: made.inboxInstead,
    repeat: made.repeat,
    view,
    read: newTaskRead(task, schema),
  };
}
