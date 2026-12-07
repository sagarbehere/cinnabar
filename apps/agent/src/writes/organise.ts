// [AGENT-14] [AGENT-41] ADR 250 decision 4: `rename_tag`, `delete_tag`, `update_property`. A merge and a deletion are
// choices the model makes by calling again; a select's options change as additions, relabellings and an order.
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

export const RENAME_TAG_INPUT = z.strictObject({
  from: z.string(),
  to: z.string(),
  merge: z
    .boolean()
    .optional()
    .describe('Into a tag some task already has: merge the two. The answer says when it’s needed.'),
  ...REQUEST_ID_INPUT,
});

export const DELETE_TAG_INPUT = z.strictObject({
  tag: z.string(),
  confirm: z
    .boolean()
    .optional()
    .describe('Without it nothing is written: the answer says how many tasks have the tag and how many views name it.'),
  ...REQUEST_ID_INPUT,
});

export const UPDATE_PROPERTY_INPUT = z.strictObject({
  id: z.string().describe('A select or multi-select property’s id (list_properties).'),
  add: z.array(z.string()).optional().describe('Labels of new options, added at the end.'),
  relabel: z
    .array(z.strictObject({ id: z.string(), label: z.string() }))
    .optional()
    .describe('Options renamed, by id.'),
  order: z.array(z.string()).optional().describe('Every option’s id, each once, in the new order.'),
  ...REQUEST_ID_INPUT,
});

const output = z.object(STEP_OUTPUT);

export const RENAME_TAG: WriteTool<typeof RENAME_TAG_INPUT> = {
  definition: {
    tool: agentTool('rename_tag'),
    title: 'Rename a tag',
    description:
      'Rename a tag on every task that has it, those in the Trash too, as Settings → Tags does; views are left as they are. Into a tag some task already has, it merges only with merge: true.',
    input: RENAME_TAG_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('rename_tag', request_id, allowed), input)),
};

export const DELETE_TAG: WriteTool<typeof DELETE_TAG_INPUT> = {
  definition: {
    tool: agentTool('delete_tag'),
    title: 'Delete a tag',
    description:
      'Take a tag off every task that has it, as Settings → Tags does. Call it first without confirm to see how many tasks and views use it.',
    input: DELETE_TAG_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('delete_tag', request_id, allowed), input)),
};

export const UPDATE_PROPERTY: WriteTool<typeof UPDATE_PROPERTY_INPUT> = {
  definition: {
    tool: agentTool('update_property'),
    title: 'Change a select’s options',
    description:
      'Add, rename or reorder the options of a select or multi-select property; nothing else of a property, and no option is removed.',
    input: UPDATE_PROPERTY_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('update_property', request_id, allowed), input)),
};
