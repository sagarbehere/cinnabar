// [AGENT-03] The read tools over the account's settings and catalogues: `get_context`, `list_views`,
// `list_properties`, `list_tags` and `list_trash`. Each reads through core and lays its answer out (`answer.ts`).
import { listTrash, loadSchema, tagUsage } from '@cinnabar/core';
import {
  agentContext,
  agentToolNamed,
  contextText,
  countLine,
  propertiesAsListed,
  viewsAsListed,
  BYTES_PER_TASK_TEXT,
} from '@cinnabar/core/agent';
import { z } from 'zod';
import { answerOf, PAGE_INPUT, PAGE_OUTPUT, pageLines, pageOf, refusalOf } from '../answer';
import { READ_HINTS, type ReadTool } from './read-tool';

const NO_INPUT = z.object({});

const GET_CONTEXT_OUTPUT = z.object({
  today: z.string().nullable().describe('Today in the home time zone (YYYY-MM-DD); null while the account has none.'),
  time: z.string().nullable().describe('The time of day there (HH:MM); null while the account has no home time zone.'),
  zone: z.string().nullable().describe('The home time zone (IANA); null while the account has none.'),
  now: z.string().describe('Now, as an instant (ISO 8601, UTC).'),
  weekStart: z.number().int().describe('The first day of the week: 1 = Monday … 7 = Sunday.'),
  workdays: z.array(z.string()).describe('The workdays (MO … SU), Monday first.'),
  timeFormat: z.enum(['24h', '12h']),
  token: z.object({
    name: z.string(),
    preset: z.string().nullable().describe('Its preset; null for one this version can’t read, which allows nothing.'),
    ceiling: z
      .number()
      .int()
      .describe(
        `The tasks its writes may change in a rolling hour; a write that changes no task (a view, a property) counts as one. Its byte limit, ${BYTES_PER_TASK_TEXT} of it, bounds what its writes add in the same hour (a long note, many views).`,
      ),
    ceilingLeft: z.number().int().describe('How many more it may change this hour.'),
    bytesLeft: z
      .number()
      .int()
      .describe('How many more bytes its writes may add this hour, a write counting its undo too.'),
  }),
  sync: z.object({
    upToDate: z.boolean().describe('Whether this agent is up to date with the account now.'),
    words: z.string().describe('Its sync status, with since when (an instant).'),
  }),
  newerData: z.boolean().describe('Whether the account holds data from a newer version: then every write is refused.'),
  update: z
    .object({
      version: z.string().describe('The newer agent’s version.'),
      page: z.string().describe('Its release’s page, where the person gets it.'),
    })
    .nullable()
    .describe('A newer agent, out: tell the person, who updates it; null when none is known.'),
});

/** [AGENT-03] `get_context`. */
export const GET_CONTEXT: ReadTool<typeof NO_INPUT> = {
  definition: {
    tool: agentToolNamed('get_context'),
    title: 'Get context',
    description:
      'Today and the time in the person’s home time zone, the week’s settings, this token’s preset and how many more tasks it may change this hour, and whether this agent is up to date with the account. Call it first: dates you read or write are in that zone.',
    input: NO_INPUT,
    output: GET_CONTEXT_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx, _args, { token, deps }) => {
    const c = await agentContext(ctx, { token, zone: deps.runner.zone(), sync: deps.sync(), update: deps.update() });
    return { result: answerOf(contextText(c), { ...c, workdays: [...c.workdays] }) };
  },
};

const LIST_VIEWS_OUTPUT = z.object({
  views: z.array(
    z.object({
      id: z.string().describe('What run_view takes.'),
      builtin: z.boolean(),
      group: z
        .object({ id: z.string(), name: z.string() })
        .nullable()
        .describe('Its sidebar group; null for a built-in view or one in Saved views.'),
      fields: z
        .object({
          name: z.string(),
          filter: z.string().describe('In the filter language query takes.'),
          icon: z.string().nullable(),
          pinned: z.boolean().describe('Whether it is in the sidebar.'),
          sort: z.unknown(),
          group_by: z.unknown(),
          hierarchy_mode: z.string(),
        })
        .loose()
        .describe('Its settings as the app’s view editor reads them.'),
      count: z.enum(['off', 'excluding', 'including']).describe('What the sidebar counts: Someday excluded or not.'),
      below: z
        .enum(['open', 'progress'])
        .describe(
          'What a parent task’s chip shows in it: how many tasks below it are open, or its progress, done of all ("4/9"). Set by layout_opts.below in update_view.',
        ),
      counts: z
        .object({ rest: z.number().int(), someday: z.number().int() })
        .nullable()
        .describe('The tasks it matches: those open in Someday, and the rest; null when its list can’t be read.'),
      problems: z.array(z.string()).describe('Why it needs repair, in the app’s words; empty when it doesn’t.'),
    }),
  ),
});

/** [AGENT-03] [AGENT-13] `list_views`. */
export const LIST_VIEWS: ReadTool<typeof NO_INPUT> = {
  definition: {
    tool: agentToolNamed('list_views'),
    title: 'List views',
    description:
      'Every view, in the order Settings → Views shows them: its id (for run_view), its group in the sidebar, its settings with its filter as text, what the sidebar counts and the counts, what a parent task’s chip shows, and why it needs repair if it does.',
    input: NO_INPUT,
    output: LIST_VIEWS_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx) => {
    const views = await viewsAsListed(ctx, await loadSchema(ctx));
    return { result: answerOf([countLine(views.length, 'view', 'views')], { views }) };
  },
};

const LIST_PROPERTIES_OUTPUT = z.object({
  properties: z.array(
    z.object({
      id: z.string(),
      key: z.string().describe('Its name in filters and in a task’s props.'),
      label: z.string(),
      type: z.string(),
      options: z.array(z.object({ id: z.string(), label: z.string() })).describe('A select’s options, in order.'),
      inherited: z.boolean().describe('Whether subtasks inherit it.'),
      problems: z.array(z.string()).describe('Why it can’t be used as it is; empty when it can.'),
    }),
  ),
});

/** [AGENT-03] `list_properties`. */
export const LIST_PROPERTIES: ReadTool<typeof NO_INPUT> = {
  definition: {
    tool: agentToolNamed('list_properties'),
    title: 'List properties',
    description:
      'The account’s properties: each one’s key (its name in filters and in a task’s props), label, type, a select’s options by id and label, and whether subtasks inherit it.',
    input: NO_INPUT,
    output: LIST_PROPERTIES_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx) => {
    const properties = propertiesAsListed(await loadSchema(ctx));
    return { result: answerOf([countLine(properties.length, 'property', 'properties')], { properties }) };
  },
};

const LIST_TAGS_OUTPUT = z.object({
  tags: z.array(
    z.object({
      tag: z.string(),
      tasks: z.number().int().describe('The tasks outside the Trash that have it.'),
      done: z.number().int().describe('How many of those are done.'),
    }),
  ),
});

/** [AGENT-03] `list_tags`. */
export const LIST_TAGS: ReadTool<typeof NO_INPUT> = {
  definition: {
    tool: agentToolNamed('list_tags'),
    title: 'List tags',
    description:
      'Every tag some task outside the Trash has, alphabetically, with how many tasks have it and how many of those are done.',
    input: NO_INPUT,
    output: LIST_TAGS_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx) => {
    const tags = await tagUsage(ctx);
    return { result: answerOf([countLine(tags.length, 'tag', 'tags')], { tags }) };
  },
};

const LIST_TRASH_INPUT = z.object(PAGE_INPUT);
const LIST_TRASH_OUTPUT = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      deletedAt: z.string().nullable().describe('When it went to the Trash (an instant).'),
      subtasks: z.number().int().describe('The subtasks deleted with it.'),
    }),
  ),
  ...PAGE_OUTPUT,
});

/** [AGENT-03] `list_trash`. */
export const LIST_TRASH: ReadTool<typeof LIST_TRASH_INPUT> = {
  definition: {
    tool: agentToolNamed('list_trash'),
    title: 'List the Trash',
    description:
      'What is in the Trash, newest first: each task deleted with its subtasks once, with when it was deleted and how many subtasks went with it. Paged.',
    input: LIST_TRASH_INPUT,
    output: LIST_TRASH_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx, args) => {
    const page = pageOf(await listTrash(ctx), (item) => item.id, args);
    if ('refusal' in page) return { result: refusalOf(page.refusal), refused: 'input' };
    const lines = [countLine(page.total, 'task in the Trash', 'tasks in the Trash'), ...pageLines(page)];
    return { result: answerOf(lines, { ...page }) };
  },
};
