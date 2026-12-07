// [AGENT-40] [AGENT-13] [AGENT-23] ADR 250 decisions 4 and 17: `create_view`, `update_view`, `delete_view`. A view's fields
// as `list_views` lists them; core's step takes each only as the app reads it, and checks what the editor's Save checks.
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

/** [AGENT-40] A view's fields, as `list_views` lists them. */
const FIELDS = {
  name: z.string().optional(),
  filter: z.string().optional().describe('In the filter language query takes.'),
  icon: z.string().nullable().optional(),
  pinned: z.boolean().optional().describe('In the sidebar, shared by every device.'),
  sort: z.unknown().optional().describe('As list_views lists one.'),
  group_by: z.unknown().optional().describe('As list_views lists one.'),
  hierarchy_mode: z.enum(['context', 'flat']).optional(),
  chips: z.enum(['default', 'chosen']).optional(),
  chip_props: z.array(z.string()).optional(),
  drop_rules: z.array(z.unknown()).optional().describe('As list_views lists them.'),
  layout_opts: z.record(z.string(), z.unknown()).optional(),
};

const section = z
  .string()
  .nullable()
  .optional()
  .describe('A sidebar group’s id (list_views gives each view’s), or null for Saved views.');

export const CREATE_VIEW_INPUT = z.strictObject({
  ...FIELDS,
  name: z.string(),
  filter: z.string().describe('In the filter language query takes.'),
  section,
  ...REQUEST_ID_INPUT,
});

export const UPDATE_VIEW_INPUT = z.strictObject({
  id: z.string(),
  ...FIELDS,
  section: section.describe(
    'Move the view to this sidebar group (an id, or null for Saved views): alone in its call, with expected { section } as list_views gave its group’s id.',
  ),
  expected: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('Each field set, exactly as list_views gave it (the filter as its text).'),
  ...REQUEST_ID_INPUT,
});

export const DELETE_VIEW_INPUT = z.strictObject({ id: z.string(), ...REQUEST_ID_INPUT });

const output = z.object(STEP_OUTPUT);

export const CREATE_VIEW: WriteTool<typeof CREATE_VIEW_INPUT> = {
  definition: {
    tool: agentTool('create_view'),
    title: 'Create a view',
    description:
      'Create a view from a filter, with its settings as list_views lists them. It is in Settings → Views and the palette; in the sidebar, which every device shares, only with pinned: true.',
    input: CREATE_VIEW_INPUT,
    output,
    hints: writeHints(false),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('create_view', request_id, allowed), input)),
};

export const UPDATE_VIEW: WriteTool<typeof UPDATE_VIEW_INPUT> = {
  definition: {
    tool: agentTool('update_view'),
    title: 'Change a view',
    description:
      'Change a view’s settings. Give, in expected, each field you set as list_views gave it: if any changed since, nothing is written and the answer gives each one’s value now. Moving it to a sidebar section goes in a call of its own.',
    input: UPDATE_VIEW_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('update_view', request_id, allowed), input)),
};

export const DELETE_VIEW: WriteTool<typeof DELETE_VIEW_INPUT> = {
  definition: {
    tool: agentTool('delete_view'),
    title: 'Delete a view',
    description: 'Delete a view, as the app does. Its tasks stay; undo brings the view back.',
    input: DELETE_VIEW_INPUT,
    output,
    hints: writeHints(true),
  },
  write: async ({ request_id, ...input }, { token, runner, allowed }) =>
    stepAnswer(await runner.step(agentTokenOf(token), stepRequest('delete_view', request_id, allowed), input)),
};
