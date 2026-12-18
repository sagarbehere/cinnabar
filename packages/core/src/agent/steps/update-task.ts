// [AGENT-23] [AGENT-16] [AGENT-12] ADR 250 decision 4: `update_task`. Each field the call sets carries the value read for
// it (`expected`, by task), checked in the step by `updateTasksIfUnchanged`, which writes nothing when any changed since.
// A date comes as a phrase for that field and is written as its picker writes it; a property's value as its editor reads
// it; tags and a multi-select's options as additions and removals; `notes_append` read and added in the step; a repeat
// alone in its call. No status: completing and reopening are their own tools.
import { DATE_FIELDS, DATE_GROUPS, FLAG_FIELDS, type FlagField, type TaskKind } from '@cinnabar/filter';
import type { AgentStep } from '../../commands/describe-step';
import type { CoreContext } from '../../context';
import { updateTasksIfUnchanged, type TaskSet } from '../../operations/if-unchanged';
import type { TaskUpdate } from '../../operations/tasks';
import type { ListDelta } from '../../list-delta';
import type { Schema } from '../../query';
import { weekStart } from '../../settings';
import type { Tx } from '../../tx';
import { isRefusal, refused, type StepRefusal } from '../checks';
import { STALE_TEXT } from '../words';
import { dateEdit, readValueEdit } from './fields';
import { oneLineName } from '../../one-line';

/** [AGENT-23] `update_task`'s input, as its schema takes it: the tasks, the fields set, and what was read for each. */
export type UpdateTaskInput = {
  ids: readonly string[];
  title?: string | undefined;
  /** The notes whole; `null` clears them. */
  notes?: string | null | undefined;
  /** [AGENT-23] Text added on a line of its own after each task's notes: no expected value. */
  notes_append?: string | undefined;
  /** Each a phrase for that date ("fri 5pm", "5pm", "none"); `null` clears it. */
  do_date?: string | null | undefined;
  due_date?: string | null | undefined;
  deadline?: string | null | undefined;
  /** [AGENT-16] Added and removed; `null` clears them. */
  tags?: ListDelta | null | undefined;
  /** By key: a value as the property's editor reads it (a date property's as a date's phrase), `null` to clear, a multi-select's as `{ add, remove }` by label. */
  props?: Readonly<Record<string, string | null | ListDelta>> | undefined;
  /** A repeat phrase, or `null` to remove it: alone in its call. */
  repeat?: string | null | undefined;
  /** [DATA-69] A task or a reminder. */
  kind?: TaskKind | undefined;
  /** [AGENT-23] By task id: each field set, as `get_task` read it. A task left out expects nothing. */
  expected?: Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined;
} & { [F in FlagField]?: boolean | null | undefined };

/** [AGENT-23] The patch the call's fields make, each read by its own reader; or the first that can't be read. */
async function patchOf(ctx: CoreContext, schema: Schema, input: UpdateTaskInput): Promise<TaskUpdate | StepRefusal> {
  const day = { today: ctx.clock.today(), weekStart: await weekStart(ctx) };
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.kind !== undefined) patch.kind = input.kind;
  for (const field of DATE_FIELDS) {
    const phrase = input[field];
    if (phrase === undefined) continue;
    const read = dateEdit(field, phrase, day);
    if (typeof read === 'string') return refused('input', read);
    Object.assign(patch, read);
  }
  for (const flag of FLAG_FIELDS) if (input[flag] !== undefined) patch[flag] = input[flag];
  if (input.tags !== undefined) patch.tags = input.tags;
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.props ?? {})) {
    const read = readValueEdit(schema, key, value, day);
    if ('problem' in read) return refused('input', read.problem);
    props[key] = read.value;
  }
  if (Object.keys(props).length) patch.props = props;
  return patch as TaskUpdate;
}

/** [AGENT-24] The fields a step set, as `update_task` names them: a date once for its group, a property as `props.<key>`. */
function fieldsSet(patch: TaskUpdate, appending: boolean): string[] {
  const { props, ...fields } = patch;
  const named = Object.keys(fields).map((f) => DATE_FIELDS.find((d) => DATE_GROUPS[d].time === f) ?? f);
  return [
    ...new Set([...named, ...(appending ? ['notes'] : []), ...Object.keys(props ?? {}).map((k) => `props.${k}`)]),
  ];
}

/** [AGENT-23] [AGENT-24] `update_task`'s step: the fields set if each still reads as it was read, in the app's words. */
export async function updateTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: UpdateTaskInput,
): Promise<AgentStep | StepRefusal> {
  const { ids, notes_append, repeat } = input;
  const patch = await patchOf(ctx, schema, input);
  if (isRefusal(patch)) return patch;
  const fields = fieldsSet(patch, notes_append !== undefined);
  if (!fields.length && repeat === undefined) return refused('input', 'Give update_task a field to set.');
  const set: TaskSet = {
    ...(Object.keys(patch).length ? { patch } : {}),
    ...(repeat === undefined ? {} : { repeat }),
    ...(notes_append === undefined ? {} : { notesAppend: notes_append }),
  };
  const expected = Object.fromEntries([...ids.map((id) => [id, {}]), ...Object.entries(input.expected ?? {})]);
  const r = await updateTasksIfUnchanged(tx, ctx, schema, { ids, set, expected });
  if (r.stale.length) return refused('stale', STALE_TEXT, { stale: r.stale });
  if (r.repeat) return { kind: 'repeat', outcome: r.repeat };
  // [DATA-68] a title set is quoted as it is stored
  const titles = ids.map((id) =>
    input.title === undefined ? (schema.filter.tasks?.titleOf(id) ?? '') : oneLineName(input.title),
  );
  return { kind: 'changed', ids, fields, titles };
}
