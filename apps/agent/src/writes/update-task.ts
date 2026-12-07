// [AGENT-23] [AGENT-16] [AGENT-12] ADR 250 decision 4: `update_task`. Each field set carries what get_task read for it
// (`expected`), checked by core's step; dates as phrases; lists by delta; no status (completing and reopening are their
// own tools).
import { NO_STATUS_TEXT, wholeListText } from '@cinnabar/core/agent';
import { z } from 'zod';
import { agentTool } from '../definition';
import { agentTokenOf, REQUEST_ID_INPUT, STEP_OUTPUT, stepAnswer, writeHints, type WriteTool } from './write-tool';

const date = (which: string) =>
  z
    .string()
    .nullable()
    .optional()
    .describe(
      `The ${which} as a phrase, as the app’s date picker reads one: “fri” (keeps its time), “5pm” (keeps its day), “fri 5pm”; null clears it.`,
    );

/** [AGENT-16] Additions and removals; never a whole list. */
const delta = (what: string, of: string) =>
  z
    .union(
      [z.strictObject({ add: z.array(z.string()).optional(), remove: z.array(z.string()).optional() }), z.null()],
      {
        error: wholeListText(what),
      },
    )
    .describe(`${of} to add and remove, { add, remove }; null clears them. Never a whole list.`);

const flag = z.boolean().nullable().optional().describe('Yes or no; null follows the parent again.');

export const UPDATE_TASK_INPUT = z.strictObject({
  ids: z.array(z.string()).min(1).describe('The tasks to change: every field set is set on each.'),
  title: z.string().optional(),
  notes: z.string().nullable().optional().describe('The notes whole, replacing them; null clears them.'),
  notes_append: z
    .string()
    .optional()
    .describe('Text added on a line of its own after each task’s notes; needs no expected value. Not with notes.'),
  do_date: date('day to do it'),
  due_date: date('due date'),
  deadline: date('deadline'),
  inbox: flag,
  someday: flag,
  tags: delta('tags', 'Tags').optional(),
  props: z
    .record(
      z.string(),
      z.union([z.string(), z.null(), delta('a multi-select', 'Options, by label,')], {
        error: wholeListText('a multi-select'),
      }),
    )
    .optional()
    .describe(
      'By property key (list_properties): a value as the app’s editor takes it, a select’s option by its label; null clears it; a multi-select’s options as { add, remove } by label.',
    ),
  repeat: z
    .string()
    .nullable()
    .optional()
    .describe('A repeat phrase (“every week”), or null to remove the repeat: alone in its call, with no other field.'),
  expected: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .optional()
    .describe(
      'By task id: for each field set, its value exactly as get_task returned it (the notes by notes_digest; a date by its whole entry; a flag as { value, own }; a property under props by key; the repeat as { phrase, state }). Tags, a multi-select’s additions and removals, and notes_append need none.',
    ),
  status: z.never({ error: NO_STATUS_TEXT }).optional().describe(NO_STATUS_TEXT),
  ...REQUEST_ID_INPUT,
});

export const UPDATE_TASK: WriteTool<typeof UPDATE_TASK_INPUT> = {
  definition: {
    tool: agentTool('update_task'),
    title: 'Change tasks',
    description:
      'Change fields of one or several tasks. Read each with get_task first and give, in expected, each field you set as you read it: if any changed since, nothing is written and the answer gives each one’s value now. Dates as phrases, tags and a multi-select’s options as additions and removals, a repeat in a call of its own. To complete or reopen a task, use complete_task or reopen_task. Due dates and deadlines are set in the home time zone.',
    input: UPDATE_TASK_INPUT,
    output: z.object(STEP_OUTPUT),
    hints: writeHints(true),
  },
  write: async (args, { token, runner, allowed }) => {
    const { request_id, status: _none, ...input } = args;
    const request = {
      tool: 'update_task' as const,
      ...(request_id === undefined ? {} : { requestId: request_id }),
      ...(allowed === undefined ? {} : { allowed }),
    };
    return stepAnswer(await runner.step(agentTokenOf(token), request, input));
  },
};
