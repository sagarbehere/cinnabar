// [AGENT-10] ADR 250 decision 4: `create_task`. Its fields come as phrases, each read by the app's reader for that field
// (core's step); or one quick-entry line. Every answer says what was read; `dry_run` answers only that.
import { LINKING_TEXT } from '../reads/tasks';
import { DRY_RUN_TEXT, isRefusal } from '@cinnabar/core/agent';
import { TASK_KINDS } from '@cinnabar/filter';
import { z } from 'zod';
import { answerOf } from '../answer';
import {
  changedOutput,
  refusalAnswer,
  REQUEST_ID_INPUT,
  STEP_OUTPUT,
  stepAnswer,
  writeHints,
  stepTool,
  ONE_LINE_TEXT,
} from './write-tool';

const date = (which: string) =>
  z
    .string()
    .optional()
    .describe(`The ${which} as a phrase, its time with it if it has one: “fri”, “tomorrow 5pm”, “2026-10-02 09:30”.`);

/** [DATA-69] A task, or a reminder: something only to be told about, dismissed where a task is completed (ADR 260). */
const KIND = z
  .enum(TASK_KINDS)
  .describe(
    '“task” (the default) or “reminder”: a notice with nothing to do but be told, dismissed where a task is completed. Allowed beside a line.',
  );

export const CREATE_TASK_INPUT = z.strictObject({
  title: z
    .string()
    .optional()
    .describe(`The title, exactly as it should read: it is never read for fields. ${ONE_LINE_TEXT}`),
  line: z
    .string()
    .optional()
    .describe(
      'Instead of a title and fields: one line the person dictated word for word, read as the app’s quick entry reads it (“Call mum tomorrow 5pm #family”). Check what was read in the answer, or first with dry_run.',
    ),
  notes: z.string().optional(),
  do_date: date('day to do it'),
  due_date: date('due date'),
  deadline: date('deadline'),
  repeat: z.string().optional().describe('A repeat phrase: “every week”, “every mon 9am”, “every 2 weeks after done”.'),
  inbox: z.boolean().optional().describe('In the Inbox: yes unless false, or the task has a do date, tags or Someday.'),
  someday: z.boolean().optional(),
  kind: KIND.optional(),
  tags: z.array(z.string()).optional(),
  props: z
    .record(z.string(), z.union([z.string(), z.array(z.string())]))
    .optional()
    .describe(
      'By property key (list_properties): a value as the app’s editor takes it; a select’s option by its label; a multi-select’s as a list; a date property’s as a phrase, as do_date takes one (“fri 5pm”).',
    ),
  parent_id: z.string().optional().describe('Make it a subtask of this task: it inherits from it.'),
  view_id: z
    .string()
    .optional()
    .describe('Add it in this view (list_views): the view’s rules fill it in, as adding there in the app does.'),
  after: z.string().optional().describe('Place it after this sibling task.'),
  before: z.string().optional().describe('Place it before this sibling task.'),
  dry_run: z.boolean().optional().describe('Only say what the call would read, writing nothing.'),
  ...REQUEST_ID_INPUT,
});

/** [AGENT-10] What was read of each field, as the answer says it. */
const READ_FIELDS = z
  .object({
    notes: z.string(),
    do_date: z.string(),
    do_time: z.string(),
    due_date: z.string(),
    due_time: z.string(),
    deadline: z.string(),
    deadline_time: z.string(),
    repeat: z.string().describe('The repeat’s phrase, with the time at its end.'),
    inbox: z.boolean(),
    someday: z.boolean(),
    kind: z.enum(TASK_KINDS),
    tags: z.array(z.string()),
    props: z.record(z.string(), z.string().nullable()).describe('Each value as the app’s editor shows it.'),
    parent_id: z.string(),
    view_id: z.string(),
    position: z.union([z.object({ after: z.string() }), z.object({ before: z.string() })]),
  })
  .partial();

const READ_OUTPUT = z
  .object({ title: z.string(), fields: READ_FIELDS })
  .nullable()
  .describe('What the call read: the title, and each field as the task is made from it (none on a retry’s answer).');

const output = z.object({
  ...STEP_OUTPUT,
  read: READ_OUTPUT,
  dry_run: z.boolean().describe('Whether this was a dry run, which wrote nothing.'),
});

export const CREATE_TASK = stepTool(
  'create_task',
  {
    title: 'Create a task',
    description: `Create a task. Give a title and each field as a phrase for that field (dates with their time: “fri 5pm”; a repeat: “every week”), or one line the person dictated, read as the app’s quick entry reads it. A top-level task goes to the Inbox unless it is given a do date, tags or Someday, or inbox: false. Due dates and deadlines are set in the home time zone. ${LINKING_TEXT}`,
    input: CREATE_TASK_INPUT,
    output,
    hints: writeHints(false),
  },
  async ({ dry_run, request_id: _id, ...task }, { step, preview }) => {
    if (dry_run) {
      const read = await preview(task);
      if (isRefusal(read)) return refusalAnswer(read);
      const none = changedOutput({ tasks: [], views: [] });
      const data = { step_id: null, label: null, toast: null, changed: none, again: false, read, dry_run: true };
      return { result: answerOf([DRY_RUN_TEXT], data) };
    }
    const r = await step(task);
    return stepAnswer(r, {
      made: (made) => ({ read: made.kind === 'created' ? (made.read ?? null) : null, dry_run: false }),
      again: { read: null, dry_run: false }, // what was read isn't kept for a retry
    });
  },
);
