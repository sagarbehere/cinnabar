// [AGENT-39] [TREE-13] ADR 250 decision 4: `move_task`, `move_to_view`, `delete_task`, `restore_task`. Each runs core's
// step for the operation the app's drop, *Move to…*, Delete and Restore run; `move_to_view`'s dry run reads the plan the
// move makes.
import { MOVE_PREVIEW_TEXT } from '@cinnabar/core/agent';
import { z } from 'zod';
import { answerOf } from '../answer';
import { agentTool } from '../definition';
import {
  agentTokenOf,
  changedOutput,
  refusalAnswer,
  REQUEST_ID_INPUT,
  STEP_OUTPUT,
  stepAnswer,
  stepRequest,
  writeHints,
  type WriteTool,
} from './write-tool';

const IDS = z.array(z.string()).min(1);
const output = z.object(STEP_OUTPUT);

export const MOVE_TASK_INPUT = z.strictObject({
  ids: IDS.describe('The tasks to move, kept in this order, with their subtasks.'),
  parent_id: z.string().nullable().describe('The task to move them under, or null for the top level.'),
  after: z.string().optional().describe('Place them after this subtask of the parent (last when neither is given).'),
  before: z.string().optional().describe('Place them before this subtask of the parent.'),
  ...REQUEST_ID_INPUT,
});

export const MOVE_TO_VIEW_INPUT = z.strictObject({
  ids: IDS.describe('The tasks to move.'),
  view_id: z.string().describe('The view (list_views) whose rules the tasks take, as the app’s Move to… gives them.'),
  subtasks: z
    .enum(['all', 'only-this'])
    .optional()
    .describe(
      'When the view’s rules complete a task with open subtasks: "all" completes them too, "only-this" leaves them open.',
    ),
  dry_run: z
    .boolean()
    .optional()
    .describe('Only say what the view’s rules would change for each task, writing nothing.'),
  ...REQUEST_ID_INPUT,
});

export const DELETE_TASK_INPUT = z.strictObject({
  ids: IDS.describe('The tasks to move to the Trash, with their subtasks.'),
  ...REQUEST_ID_INPUT,
});

export const RESTORE_TASK_INPUT = z.strictObject({
  id: z.string().describe('A task in the Trash (list_trash): it comes back with its branch.'),
  ...REQUEST_ID_INPUT,
});

/** [AGENT-39] What a move to a view would do to one task, as its dry run lists it. */
const PLANNED = z.object({
  taskId: z.string(),
  outcome: z.enum(['changed', 'already', 'failed']),
  changes: z.array(z.object({ field: z.string(), action: z.string(), value: z.unknown().optional() })),
  message: z.string().optional().describe('“Already in Today”, or why it can’t go.'),
});

const moveToViewOutput = z.object({
  ...STEP_OUTPUT,
  planned: z
    .object({ view: z.string(), tasks: z.array(PLANNED) })
    .nullable()
    .describe('A dry run’s answer: what the view’s rules would change for each task.'),
  dry_run: z.boolean(),
});

export const MOVE_TASK: WriteTool<typeof MOVE_TASK_INPUT> = {
  definition: {
    tool: agentTool('move_task'),
    title: 'Move tasks',
    description:
      'Move tasks under another task, or to the top level, as dragging them does: last among its subtasks, or after or before one of them. A move into a task’s own subtasks is refused.',
    input: MOVE_TASK_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('move_task', request_id, allowed), input)),
};

export const MOVE_TO_VIEW: WriteTool<typeof MOVE_TO_VIEW_INPUT> = {
  definition: {
    tool: agentTool('move_to_view'),
    title: 'Move tasks to a view',
    description:
      'Move tasks to a view by its rules, as the app’s Move to… does: each task takes what the view’s filter needs (a date, a tag, Someday…). Use dry_run first to see what that would change; it doesn’t ask about open subtasks, which only the move does.',
    input: MOVE_TO_VIEW_INPUT,
    output: moveToViewOutput,
    hints: writeHints(false),
  },
  write: async ({ request_id, dry_run, ...input }, { token, runner, allowed }) => {
    if (dry_run) {
      const plan = await runner.preview(agentTokenOf(token), 'move_to_view', input);
      if ('kind' in plan) return refusalAnswer(plan);
      const none = changedOutput({ tasks: [], views: [] });
      const planned = { view: plan.viewName, tasks: plan.results };
      const data = { step_id: null, label: null, toast: null, changed: none, again: false, planned, dry_run: true };
      return { result: answerOf([MOVE_PREVIEW_TEXT], data) };
    }
    const r = await runner.step(agentTokenOf(token), stepRequest('move_to_view', request_id, allowed), input);
    return stepAnswer(r, { made: () => ({ planned: null, dry_run: false }), again: { planned: null, dry_run: false } });
  },
};

export const DELETE_TASK: WriteTool<typeof DELETE_TASK_INPUT> = {
  definition: {
    tool: agentTool('delete_task'),
    title: 'Delete tasks',
    description:
      'Move tasks to the Trash with their subtasks, as the app’s Delete does. Never forever: restore_task brings one back, and the person empties the Trash.',
    input: DELETE_TASK_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('delete_task', request_id, allowed), input)),
};

export const RESTORE_TASK: WriteTool<typeof RESTORE_TASK_INPUT> = {
  definition: {
    tool: agentTool('restore_task'),
    title: 'Restore a task',
    description: 'Bring a task back from the Trash with its branch, as the Trash’s Restore does.',
    input: RESTORE_TASK_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('restore_task', request_id, allowed), input)),
};
