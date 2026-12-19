// [AGENT-03] [AGENT-05] [AGENT-22] The read tools over tasks: `run_view`, `query` and `get_task`. Each reads through core
// (`agent/task-reads.ts`, `readTaskAsRead`), pages a list by its outline and lays its answer out (`answer.ts`).
import {
  loadSchema,
  taskAddress,
  taskAddressPattern,
  viewCountText,
  type CoreContext,
  type Schema,
} from '@cinnabar/core';
import {
  agentToolNamed,
  countLine,
  explainQuery,
  listedItems,
  queryFilter,
  queryRun,
  readTaskAsRead,
  TASK_GONE_TEXT,
  TASK_IN_TRASH_TEXT,
  VIEW_GONE_TEXT,
  VIEW_NEEDS_REPAIR_TEXT,
  viewRun,
} from '@cinnabar/core/agent';
import { TASK_KINDS } from '@cinnabar/filter';
import { z } from 'zod';
import { answerOf, PAGE_INPUT, PAGE_OUTPUT, pageLines, pageOf, refusalOf } from '../answer';
import type { ToolAnswer } from '../service';
import { agentCommand } from '../command-text';
import { READ_HINTS, type ReadTool } from './read-tool';

/**
 * [AGENT-49] How a task and a note elsewhere link, which `get_task`, `create_task` and `query` say: the note's link kept
 * in a property of type url the person makes, the task found by it; the task's own address opens it in the app.
 */
export const LINKING_TEXT =
  'To link a task to a note elsewhere, keep the note’s link in a property of type url (list_properties names it; the person makes it in the app) and find the task by it with query (<key> = "…", or contains); a task’s address, from get_task, opens it in the app. There is no built-in link field.';

/** [AGENT-49] A task's address: the app's always, the web app's where the agent is told it. */
const ADDRESS = z
  .object({
    app: z.string().describe(`Opens the task in the Mac and iPhone apps: ${taskAddressPattern()}.`),
    web: z
      .string()
      .optional()
      .describe(
        `Opens it in the web app; only when the agent is told the web app’s address (${agentCommand`web-app set <address>`}).`,
      ),
  })
  .describe('The task’s address, to put in a note or a message: opening it shows the task in the app.');

/** [DATA-69] A task or a reminder (ADR 260): a reminder's completion is its dismissal. */
const KIND_READ = z
  .enum(TASK_KINDS)
  .describe('“task”, or “reminder”: a notice, dismissed (complete_task) where a task is completed.');
const TASK_REF = z.object({ id: z.string(), title: z.string().nullable() });
const SET_IN = z.object({ zone: z.string(), date: z.string(), time: z.string() });
const DATE = z.object({
  date: z.string().describe('The day it shows on in the home time zone.'),
  time: z.string().nullable(),
  setIn: SET_IN.optional().describe('A fixed time set in another zone, as it reads there.'),
  from: TASK_REF.optional().describe('The task it is inherited from.'),
});
const PROPERTY = z.object({
  key: z.string(),
  name: z.string(),
  type: z.string(),
  value: z.unknown(),
  text: z.string().nullable().describe('The value as the app shows it.'),
  setIn: SET_IN.optional(),
  from: TASK_REF.optional(),
});
const LISTED_TASK = z.object({
  id: z.string().describe('What get_task takes.'),
  title: z.string(),
  status: z.enum(['open', 'done']),
  kind: KIND_READ,
  parent: TASK_REF.nullable(),
  dates: z.record(z.string(), DATE).describe('Each date it shows (do_date, due_date, deadline), by field.'),
  flags: z.record(z.string(), z.boolean()).describe('Each flag (inbox, someday) as it reads, inherited or its own.'),
  tags: z.array(z.string()),
  properties: z.array(PROPERTY).describe('Each property it has a value for.'),
  repeat: z.string().nullable().describe('Its repeat in the canonical phrase.'),
  hasNotes: z.boolean(),
});
const LISTED_ITEM = z.object({
  depth: z.number().int().describe('Its indent in the list.'),
  context: z.boolean().describe('Shown only for the tasks below it: it doesn’t match itself.'),
  group: z.string().nullable().optional().describe('The group it is shown in, by its value, in a grouped list.'),
  time: z.string().optional().describe('Shown in the “At a set time” section, at this time.'),
  openBelow: z.number().int().describe('Open tasks below it that the list matches.'),
  task: LISTED_TASK,
});
const COUNT = z.object({ rest: z.number().int(), someday: z.number().int() });

/** [AGENT-35] An outline item's place in its list, which pages it: a task drawn for context may show in several groups. */
const placeOf = (i: { id: string; groupValue?: string | null; timed?: true }) =>
  JSON.stringify([i.timed ? 'timed' : (i.groupValue ?? null), i.id]);

/** [AGENT-03] [AGENT-35] A page of an outline's items, each read with its task; or the stale cursor's refusal. */
async function listPage(
  ctx: CoreContext,
  schema: Schema,
  list: { items: Parameters<typeof listedItems>[2]; shownBelow: Parameters<typeof listedItems>[3] },
  args: { limit?: number | undefined; cursor?: string | undefined },
) {
  const page = pageOf(list.items, placeOf, args);
  if ('refusal' in page) return page;
  return { ...page, items: await listedItems(ctx, schema, page.items, list.shownBelow) };
}

/** A call refused for what it asked (an id not there, a filter that doesn't read, a stale cursor): nothing read. */
const inputRefused = (refusal: string): ToolAnswer => ({ result: refusalOf(refusal), refused: 'input' });

const RUN_VIEW_INPUT = z.object({ view_id: z.string().describe('From list_views.'), ...PAGE_INPUT });
const RUN_VIEW_OUTPUT = z.object({
  view: z.object({ id: z.string(), name: z.string() }),
  problems: z.array(z.string()).describe('Why it needs repair, when its list can’t be read; empty when it can.'),
  groupingGone: z.string().nullable().describe('Its grouping can’t be read: the list is shown ungrouped.'),
  count: COUNT.nullable().describe(
    'The tasks it matches, as its header counts them: those open in Someday, and the rest.',
  ),
  items: z.array(LISTED_ITEM),
  ...PAGE_OUTPUT,
});

/** [AGENT-03] `run_view`. */
export const RUN_VIEW: ReadTool<typeof RUN_VIEW_INPUT> = {
  definition: {
    tool: agentToolNamed('run_view'),
    title: 'Run a view',
    description:
      'A view’s list as the app shows it, by the view’s id (from list_views): its tasks in its order, each with its depth, its group, whether it is shown only for context, and the task as read. Paged.',
    input: RUN_VIEW_INPUT,
    output: RUN_VIEW_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx, args) => {
    const schema = await loadSchema(ctx);
    const run = await viewRun(ctx, schema, args.view_id);
    if (run.kind === 'gone') return inputRefused(VIEW_GONE_TEXT);
    const ids = [args.view_id]; // [AGENT-07] a view the account holds
    if (run.kind === 'needsRepair') {
      const data = {
        view: { id: args.view_id, name: run.name },
        problems: [...run.reasons],
        groupingGone: null,
        count: null,
      };
      return {
        result: answerOf([VIEW_NEEDS_REPAIR_TEXT], { ...data, items: [], total: 0, more: 0, cursor: null }),
        ids,
      };
    }
    const page = await listPage(ctx, schema, run, args);
    if ('refusal' in page) return { ...inputRefused(page.refusal), ids };
    const lines = [
      countLine(page.total, 'task shown', 'tasks shown'),
      `It matches ${viewCountText(run.count)}.`,
      ...pageLines(page),
    ];
    const view = { id: args.view_id, name: run.name };
    const data = { view, problems: [], groupingGone: run.groupingGone, count: run.count, ...page };
    return { result: answerOf(lines, data), ids };
  },
};

const QUERY_INPUT = z.object({
  filter: z
    .string()
    .optional()
    .describe('In the filter language, as a view’s filter is written: "open & due <= today".'),
  ast: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'The filter’s tree: { all: [trees] }, { any: [trees] }, { not: tree }, { field, op, value } (op eq, neq, lt, lte, gt, gte, in, nin or another the language writes), { under: taskId, includeSelf? }, or { sql: whereExpression }.',
    ),
  sql_where: z.string().optional().describe('One read-only WHERE expression over tasks_v, never a whole query.'),
  explain: z.boolean().optional().describe('Answer only the filter as the language writes it, and its count.'),
  ...PAGE_INPUT,
});
const QUERY_OUTPUT = z.object({
  filter: z.string().describe('The filter as the language writes it.'),
  count: COUNT.describe('What it matches: those open in Someday, and the rest.'),
  items: z.array(LISTED_ITEM).optional(),
  ...z.object(PAGE_OUTPUT).partial().shape,
});

/** [AGENT-05] `query`. */
export const QUERY: ReadTool<typeof QUERY_INPUT> = {
  definition: {
    tool: agentToolNamed('query'),
    title: 'Query tasks',
    description: `The tasks a filter matches, flat, in the tree’s order. Give exactly one of filter (the filter language’s text), ast (its tree) or sql_where (a read-only WHERE expression over tasks_v); explain answers only the filter as written and its count. Paged. ${LINKING_TEXT}`,
    input: QUERY_INPUT,
    output: QUERY_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx, args) => {
    const schema = await loadSchema(ctx);
    const asked = queryFilter(schema, args);
    if ('problem' in asked) return inputRefused(asked.problem);
    const explained = await explainQuery(ctx, schema, asked.filter);
    if (args.explain) return { result: answerOf([`It matches ${viewCountText(explained.count)}.`], explained) };
    const page = await listPage(ctx, schema, await queryRun(ctx, schema, asked.filter), args);
    if ('refusal' in page) return inputRefused(page.refusal);
    const lines = [countLine(page.total, 'task matches', 'tasks match'), ...pageLines(page)];
    return { result: answerOf(lines, { ...explained, ...page }) };
  },
};

/** [AGENT-48] [UI-10] Of the tasks below a task at every level, how many are done, of all that count. */
const PROGRESS = z
  .object({ done: z.number().int(), total: z.number().int() })
  .describe(
    'Its progress: of the tasks below it at every level, how many are done of all of them (a repeating task counts as one open task, its done occurrences not at all; the Trash never). The app shows it as "4/9" in a view that chooses progress.',
  );

const GET_TASK_INPUT = z.object({ id: z.string().describe('A task’s id, from a list or another read.') });
const GET_TASK_OUTPUT = z.object({
  state: z.enum(['task', 'trash', 'gone']).describe('Read; in the Trash; or deleted forever, or no such task.'),
  task: z
    .object({
      id: z.string(),
      title: z.string(),
      notes: z.string().nullable(),
      notesDigest: z.string().describe('What update_task takes as the notes you read.'),
      status: z.enum(['open', 'done']),
      kind: KIND_READ,
      completed: z.string().nullable().describe('When it was completed (an instant); null while open.'),
      created: z.object({ at: z.string(), by: z.string().nullable() }).describe('When, and by which device or agent.'),
      updated: z.object({ at: z.string(), by: z.string().nullable() }),
      occurrenceOf: TASK_REF.nullable().describe('A done occurrence’s series.'),
      parent: TASK_REF.nullable(),
      dates: z.record(z.string(), DATE.nullable()),
      flags: z
        .record(
          z.string(),
          z.object({
            value: z.boolean(),
            own: z.boolean().nullable().describe('Its own setting; null when it follows its parent.'),
            parent: z.object({ value: z.boolean(), from: TASK_REF.optional() }).describe('What following it gives.'),
            from: TASK_REF.optional(),
          }),
        )
        .describe('Each flag (inbox, someday).'),
      tags: z.array(z.string()),
      properties: z.array(PROPERTY),
      repeat: z
        .object({
          phrase: z.string().nullable(),
          state: z.enum(['moves', 'last', 'inert', 'unreadable']),
          done: z.boolean(),
          next: z.string().optional().describe('The date completing it moves it to.'),
          occurrence: z
            .string()
            .optional()
            .describe(
              'While open, the occurrence a completion or a skip is for: give it to complete_task and skip_occurrence.',
            ),
        })
        .nullable(),
      progress: PROGRESS,
      address: ADDRESS,
    })
    .optional(),
  openSubtasks: z
    .array(z.object({ id: z.string(), title: z.string(), openBelow: z.number().int(), progress: PROGRESS }))
    .optional(),
  recentOccurrences: z
    .array(z.object({ id: z.string(), date: z.string().nullable(), completed: z.string().nullable() }))
    .optional()
    .describe('A series’ last done occurrences, the newest first.'),
});

/** [AGENT-49] A task's address as `get_task` gives it: the app's, and the web app's where the settings name one. */
const addressOf = (app: { app: string }, id: string, webApp: string | null) =>
  webApp === null ? app : { ...app, web: taskAddress(id, webApp) };

/** [AGENT-22] `get_task`. */
export const GET_TASK: ReadTool<typeof GET_TASK_INPUT> = {
  definition: {
    tool: agentToolNamed('get_task'),
    title: 'Get a task',
    description: `One task as the person reads it in the app: its notes, dates in the home time zone and where inherited ones come from, flags, tags, properties, repeat, its progress (done of all the tasks below it), its open subtasks with theirs, a series’ recent done occurrences and its address. Says so when it is in the Trash or gone. ${LINKING_TEXT}`,
    input: GET_TASK_INPUT,
    output: GET_TASK_OUTPUT,
    hints: READ_HINTS,
  },
  read: async (ctx, args, call) => {
    const read = await readTaskAsRead(ctx, await loadSchema(ctx), args.id);
    if (read.kind !== 'task') {
      if (read.kind === 'gone') return { result: answerOf([TASK_GONE_TEXT], { state: 'gone' }) };
      return { result: answerOf([TASK_IN_TRASH_TEXT], { state: 'trash' }), ids: [args.id] }; // [AGENT-07] one it holds
    }
    const ids = [args.id]; // [AGENT-07] a task the account holds
    const { openSubtasks, recentOccurrences } = read;
    const task = { ...read.task, address: addressOf(read.task.address, args.id, call.deps.webApp()) };
    return { result: answerOf([], { state: 'task', task, openSubtasks, recentOccurrences }), ids };
  },
};
