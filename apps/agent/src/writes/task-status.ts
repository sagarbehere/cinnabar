// [AGENT-11] [AGENT-38] [AGENT-12] ADR 250 decision 4: `complete_task`, `reopen_task`, `skip_occurrence`. A repeating task
// is named with the occurrence get_task read, which core's step compares in its turn; open subtasks are a choice the
// model makes by calling again (a refusal it can act on, never a protocol error).
import { z } from 'zod';
import { agentTool } from '../definition';
import {
  agentTokenOf,
  REQUEST_ID_INPUT,
  STEP_OUTPUT,
  stepAnswer,
  stepRequest,
  writeHints,
  type WriteTool,
} from './write-tool';

/** [AGENT-38] A task as named to complete or skip: a repeating one with the occurrence read for it. */
const TASKS = z
  .array(
    z.strictObject({
      id: z.string(),
      occurrence: z
        .string()
        .optional()
        .describe(
          'For a repeating task: repeat.occurrence as get_task read it. A task that doesn’t repeat takes none.',
        ),
    }),
  )
  .min(1);

export const COMPLETE_TASK_INPUT = z.strictObject({
  tasks: TASKS.describe('The tasks to complete.'),
  subtasks: z
    .enum(['all', 'only-this'])
    .optional()
    .describe('When a task has open subtasks: "all" completes them too, "only-this" leaves them open.'),
  ...REQUEST_ID_INPUT,
});

export const SKIP_OCCURRENCE_INPUT = z.strictObject({
  tasks: TASKS.describe('The repeating tasks whose occurrence to skip, each with the occurrence read.'),
  ...REQUEST_ID_INPUT,
});

export const REOPEN_TASK_INPUT = z.strictObject({
  ids: z.array(z.string()).min(1).describe('The done tasks to reopen.'),
  ...REQUEST_ID_INPUT,
});

const output = z.object(STEP_OUTPUT);

export const COMPLETE_TASK: WriteTool<typeof COMPLETE_TASK_INPUT> = {
  definition: {
    tool: agentTool('complete_task'),
    title: 'Complete tasks',
    description:
      'Complete tasks, as the app does: a repeating one moves to its next date and keeps a done copy, or its series ends. Name a repeating task with the occurrence get_task read, so one already completed on another device isn’t completed twice. A task with open subtasks needs subtasks: the answer says which.',
    input: COMPLETE_TASK_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('complete_task', request_id, allowed), input)),
};

export const REOPEN_TASK: WriteTool<typeof REOPEN_TASK_INPUT> = {
  definition: {
    tool: agentTool('reopen_task'),
    title: 'Reopen tasks',
    description: 'Reopen done tasks, as the app does; reopening never asks about subtasks.',
    input: REOPEN_TASK_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('reopen_task', request_id, allowed), input)),
};

export const SKIP_OCCURRENCE: WriteTool<typeof SKIP_OCCURRENCE_INPUT> = {
  definition: {
    tool: agentTool('skip_occurrence'),
    title: 'Skip an occurrence',
    description:
      'Skip the occurrence of repeating tasks, as the app’s Skip this one does: each moves to its next date without a done copy. Name each with the occurrence get_task read.',
    input: SKIP_OCCURRENCE_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('skip_occurrence', request_id, allowed), input)),
};
