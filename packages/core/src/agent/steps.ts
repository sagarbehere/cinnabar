// ADR 250 decision 14: the agent's write tools as steps: each takes its tool's input, already in the shape its
// schema gives, and runs the core operation the app's command for the same change runs, in the step's `Tx`. Every
// decision a tool makes (what a phrase reads as, a default, a choice needed) is here, so `apps/agent` never names an
// operation: it passes `runner.step` a tool's name and input, and the runner runs the step inside its checks.
import type { AgentStep } from '../commands/describe-step';
import type { CoreContext } from '../context';
import type { Schema } from '../query';
import type { Tx } from '../tx';
import { isRefusal, type StepRefusal } from './checks';
import type { StepToolName } from './presets';
import { createTaskStep, newTaskRead, readNewTask } from './steps/create-task';
import { deleteTaskStep, moveTaskStep, moveToViewStep, previewMoveToViewStep, restoreTaskStep } from './steps/moves';
import { deleteTagStep, renameTagStep, updatePropertyStep } from './steps/organise';
import { completeTaskStep, reopenTaskStep, skipOccurrenceStep } from './steps/task-status';
import { updateTaskStep } from './steps/update-task';
import { createViewStep, deleteViewStep, updateViewStep } from './steps/views';

/**
 * [AGENT-27] A tool's step: its operation in the step's `Tx`, returning what its words need, or a refusal (a choice
 * needed, a stale field, an input it can't take), which the runner turns into nothing written and nothing kept.
 */
export type AgentStepOf<I> = (tx: Tx, ctx: CoreContext, schema: Schema, input: I) => Promise<AgentStep | StepRefusal>;

/** A table of steps by tool name: core's (`AGENT_STEPS`), or a test's. */
export type StepTable = Readonly<Record<string, AgentStepOf<never>>>;

/** [AGENT-03] The write tools' steps, by name; each arrives with its tool. */
export const AGENT_STEPS = {
  create_task: createTaskStep,
  update_task: updateTaskStep,
  complete_task: completeTaskStep,
  reopen_task: reopenTaskStep,
  skip_occurrence: skipOccurrenceStep,
  move_task: moveTaskStep,
  move_to_view: moveToViewStep,
  delete_task: deleteTaskStep,
  restore_task: restoreTaskStep,
  create_view: createViewStep,
  update_view: updateViewStep,
  delete_view: deleteViewStep,
  rename_tag: renameTagStep,
  delete_tag: deleteTagStep,
  update_property: updatePropertyStep,
} satisfies { readonly [T in StepToolName]: AgentStepOf<never> }; // each step tool's step, and no other

/** A tool's input, as its step takes it. */
export type StepInput<S extends StepTable, T extends keyof S> = S[T] extends AgentStepOf<infer I> ? I : never;

/** [AGENT-07] The tasks and views a step's rows name, by id, in the order first touched: what the audit log and its answer list. */
export function touchedIds(set: { rows: readonly { table: string; id: string }[] }): {
  tasks: string[];
  views: string[];
} {
  const of = (table: string) => [...new Set(set.rows.filter((r) => r.table === table).map((r) => r.id))];
  return { tasks: of('task'), views: of('view') };
}

/** [AGENT-27] A tool's `dry_run`: what its call would read, in its turn, writing nothing; or why it can't be read. */
export const AGENT_PREVIEWS = {
  create_task: async (ctx: CoreContext, schema: Schema, input: StepInput<typeof AGENT_STEPS, 'create_task'>) => {
    const task = await readNewTask(ctx, schema, input);
    return isRefusal(task) ? task : newTaskRead(task, schema, ctx.clock);
  },
  move_to_view: previewMoveToViewStep,
} satisfies Partial<Record<StepToolName, (ctx: CoreContext, schema: Schema, input: never) => Promise<unknown>>>;

/** [AGENT-27] A step tool's input, as core's step takes it. */
export type AgentStepInput<T extends StepToolName> = StepInput<typeof AGENT_STEPS, T>;

/** [AGENT-27] A tool with a `dry_run`. */
export type PreviewToolName = keyof typeof AGENT_PREVIEWS;

/** [AGENT-27] A dry run's input, and what it answers. */
export type PreviewInput<T extends PreviewToolName> = Parameters<(typeof AGENT_PREVIEWS)[T]>[2];
export type PreviewResult<T extends PreviewToolName> = Awaited<ReturnType<(typeof AGENT_PREVIEWS)[T]>> | StepRefusal;
