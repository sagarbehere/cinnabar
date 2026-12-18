// [AGENT-11] [AGENT-38] [AGENT-12] ADR 250 decision 4: `complete_task`, `reopen_task`, `skip_occurrence`, each through the
// operation the app's command runs. A repeating task is named with the occurrence the call read, compared in the step's
// turn, so one the person completed or skipped on another device meanwhile isn't completed or skipped twice.
import type { AgentStep } from '../../commands/describe-step';
import type { CoreContext } from '../../context';
import { liveRowsAheadTx } from '../../live-tasks';
import { skipOccurrence } from '../../operations/repeats';
import { completeTasks, reopenTasks } from '../../operations/tasks';
import type { Schema } from '../../query';
import { seriesOccurrence, subjectOfStored } from '../../series-state';
import type { SubtaskChoice } from '../../tasks';
import type { Tx } from '../../tx';
import { refused, type StepRefusal } from '../checks';
import { NAMED_TWICE_TEXT, occurrenceMovedText, occurrenceNeededText, subtasksChoiceText } from '../words';

/** [AGENT-38] A task as `complete_task` and `skip_occurrence` name it: a repeating one with the occurrence it read. */
interface TaskOccurrence {
  id: string;
  occurrence?: string | undefined;
}

/** [AGENT-11] `complete_task`'s input. */
export interface CompleteTaskInput {
  tasks: readonly TaskOccurrence[];
  /** [TREE-11] What to do with open subtasks, when there are any. */
  subtasks?: SubtaskChoice | undefined;
}

/** [AGENT-38] `skip_occurrence`'s input. */
export interface SkipOccurrenceInput {
  tasks: readonly TaskOccurrence[];
}

/** [AGENT-12] `reopen_task`'s input: reopening never asks and never moves a series on. */
export interface ReopenTaskInput {
  ids: readonly string[];
}

/**
 * [AGENT-38] Each task's occurrence now against what the call read: a task named twice, or a repeating task without
 * one, refused; one with no occurrence or another one now refuses the call as stale, naming each with what it has now.
 * A task that isn't live is refused as the operations refuse it (`liveRowsAheadTx`). Null: go on.
 */
async function occurrenceProblem(
  tx: Tx,
  ctx: CoreContext,
  tasks: readonly TaskOccurrence[],
): Promise<StepRefusal | null> {
  const read = new Map(tasks.map((t) => [t.id, t.occurrence ?? null]));
  if (read.size < tasks.length) return refused('input', NAMED_TWICE_TEXT);
  const moved: { id: string; text: string; now: string | null }[] = [];
  for (const row of await liveRowsAheadTx(tx, ctx, [...read.keys()])) {
    const [id, subject] = [String(row.id), subjectOfStored(row)];
    const [then, now] = [read.get(id) ?? null, seriesOccurrence(subject)];
    if (then === now) continue;
    if (then === null) return refused('input', occurrenceNeededText(subject.title, subject.kind));
    moved.push({ id, now, text: occurrenceMovedText(subject.title, subject.kind, then, now) });
  }
  if (!moved.length) return null;
  const stale = moved.map(({ id, now }) => ({ id, field: 'occurrence', current: now }));
  return refused('stale', moved.map((m) => m.text).join(' '), { stale });
}

/** [AGENT-11] [AGENT-38] `complete_task`'s step: open subtasks a choice to make; a series' occurrence as read. */
export async function completeTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: CompleteTaskInput,
): Promise<AgentStep | StepRefusal> {
  const problem = await occurrenceProblem(tx, ctx, input.tasks);
  if (problem) return problem;
  const ids = input.tasks.map((t) => t.id);
  const done = await completeTasks(tx, ctx, schema, { ids, subtasks: input.subtasks });
  if ('needsChoice' in done)
    return refused('choice', subtasksChoiceText(done.needsChoice, 'complete_task'), {
      ids: done.needsChoice.openSubtasks,
    });
  return { kind: 'completed', ids };
}

/** [AGENT-38] [DATA-61] `skip_occurrence`'s step: each series' occurrence as read, skipped as *Skip this one* skips it. */
export async function skipOccurrenceStep(
  tx: Tx,
  ctx: CoreContext,
  _schema: Schema,
  input: SkipOccurrenceInput,
): Promise<AgentStep | StepRefusal> {
  const problem = await occurrenceProblem(tx, ctx, input.tasks);
  if (problem) return problem;
  return { kind: 'skipped', skipped: await skipOccurrence(tx, ctx, { ids: input.tasks.map((t) => t.id) }) };
}

/** [AGENT-12] [UI-104] `reopen_task`'s step: the tasks reopened, a done occurrence's series named as the app names it. */
export async function reopenTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: ReopenTaskInput,
): Promise<AgentStep | StepRefusal> {
  const titles = input.ids.map((id) => schema.filter.tasks?.titleOf(id) ?? '');
  return { kind: 'reopened', reopened: await reopenTasks(tx, ctx, { ids: input.ids }), titles };
}
