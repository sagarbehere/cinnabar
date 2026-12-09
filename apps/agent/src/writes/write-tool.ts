// [AGENT-27] [AGENT-24] [AGENT-17] ADR 250 decisions 5 and 14: what every write tool shares. Its call goes to core's
// runner by the tool's name and input: `apps/agent` names no operation. Its answer is the step's words as the
// app shows them, in the person's data, after a line of the agent's own; a refusal is a result the model can act on
// (`isError`), never a protocol error; a write storage reports as failed says it may not have been stored.
import { CoreError } from '@cinnabar/core';
import {
  ALREADY_DONE,
  ANSWERED_AGAIN_TEXT,
  IDS_LISTED,
  MAY_NOT_BE_STORED_TEXT,
  stepDoneText,
  agentToolNamed,
  type AgentRunner,
  type AgentStepInput,
  type AgentToken,
  type KeptStep,
  type PreviewInput,
  type PreviewResult,
  type PreviewToolName,
  type RefusalReason,
  type StepRefusal,
  type StepResult,
  type StepToolName,
  type Counted,
} from '@cinnabar/core/agent';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { z } from 'zod';
import { answerOf } from '../answer';
import type { ServedTool, ToolAnswer } from '../service';
import type { ToolDefinition } from '../definition';
import type { TokenEntry } from '../settings';

/** [AGENT-26] Every write's `request_id`: the same id again within a day answers again and writes nothing. */
export const REQUEST_ID_INPUT = {
  request_id: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe(
      'Any id of yours for this call. Sent again (a retry after a lost answer), it returns the first answer and writes nothing.',
    ),
};

/** [AGENT-24] The tasks and views a call wrote, as its answer lists them. */
export const CHANGED_OUTPUT = z
  .object({
    tasks: z.array(z.string()),
    views: z.array(z.string()),
    more: z.number().int().describe(`How many more were written past the ${IDS_LISTED} of each kind listed.`),
  })
  .describe('The ids of the tasks and views the call wrote.');

/** [AGENT-24] `changed` as an answer lists it: at most `IDS_LISTED` of each kind, then how many more. */
export function changedOutput(c: {
  tasks: readonly string[];
  views: readonly string[];
}): z.infer<typeof CHANGED_OUTPUT> {
  const more = Math.max(0, c.tasks.length - IDS_LISTED) + Math.max(0, c.views.length - IDS_LISTED);
  return { tasks: c.tasks.slice(0, IDS_LISTED), views: c.views.slice(0, IDS_LISTED), more };
}

/** [AGENT-07] Every id a call wrote, for the audit log (which lists `IDS_LISTED` and counts the rest). */
export const changedIds = (c: { tasks: readonly string[]; views: readonly string[] }): string[] => [
  ...c.tasks,
  ...c.views,
];

/** [AGENT-24] What a step's answer holds, as its output schema describes it. */
export const STEP_OUTPUT = {
  step_id: z.string().nullable().describe('The step in this token’s undo list; null when nothing needed changing.'),
  label: z.string().nullable().describe('The step’s label, as its undo list keeps it.'),
  toast: z
    .object({ message: z.string(), undo: z.boolean() })
    .nullable()
    .describe('What the app shows for the same change, and whether it offers Undo.'),
  changed: CHANGED_OUTPUT,
  again: z.boolean().describe('Whether this is a retry’s answer, kept from the first call.'),
};
/** [AGENT-24] A step's answer's output schema: every write tool that is a step answers in it. */
export const STEP_OUTPUT_SCHEMA = z.object(STEP_OUTPUT);
type StepOutput = z.infer<typeof STEP_OUTPUT_SCHEMA>;

/** [AGENT-29] [AGENT-30] A token as core's runner reads it. */
export const agentTokenOf = (t: TokenEntry): AgentToken => ({
  id: t.id,
  name: t.name,
  preset: t.preset,
  ceiling: t.ceiling,
});

/** [AGENT-26] [AGENT-30] A write call's request to core's runner: its tool, its `request_id`, what the person allowed. */
const stepRequest = <T extends string>(tool: T, requestId: string | undefined, allowed: Counted | undefined) => ({
  tool,
  ...(requestId === undefined ? {} : { requestId }),
  ...(allowed === undefined ? {} : { allowed }),
});

/** [AGENT-27] A refusal as the model reads it: its words, then what it needs to act (ids, stale fields) as the person's data. */
export function refusalAnswer(r: Omit<StepRefusal, 'reason'> & { reason: WriteRefusal }): ToolAnswer {
  const data = {
    refused: r.reason,
    ...(r.ids ? { ids: [...r.ids] } : {}),
    ...(r.stale ? { stale: r.stale.map((s) => ({ ...s })) } : {}),
    ...(r.ceiling ? { ceiling: r.ceiling } : {}),
  };
  return {
    result: { ...answerOf([r.text], data), isError: true },
    refused: r.reason,
    ids: [...(r.ids ?? [])],
    ...(r.ceiling ? { ceiling: r.ceiling } : {}),
  };
}

/** [AGENT-26] A retry's answer: the first call's (`kept`, as core reads it back), or "already done" when it can't be read. */
function answeredAgain(kept: KeptStep | null, more: Record<string, unknown>): ToolAnswer {
  if (kept === null) {
    const none = { tasks: [], views: [] };
    const out = { step_id: null, label: null, toast: null, changed: changedOutput(none), again: true, ...more };
    return { result: answerOf([ANSWERED_AGAIN_TEXT, ALREADY_DONE], out) };
  }
  const { stepId, label, toast, changed } = kept;
  const out = { step_id: stepId, label, toast, changed: changedOutput(changed), again: true, ...more };
  return { result: answerOf([ANSWERED_AGAIN_TEXT], out), step: stepId, ids: changedIds(changed) };
}

/** [AGENT-24] [AGENT-27] A step's result as the tool answers it, with the ids and step the audit log records. */
export function stepAnswer(
  r: StepResult,
  more?: {
    /** A tool's own fields from what its step returned. */
    made: (made: Extract<StepResult, { kind: 'done' }>['made']) => Record<string, unknown>;
    /** The same fields on a retry's answer, which keeps only the step's words. */
    again: Record<string, unknown>;
  },
): ToolAnswer {
  if (r.kind === 'refused') return refusalAnswer(r);
  if (r.kind === 'answered') return answeredAgain(r.kept, more?.again ?? {});
  const out: StepOutput & Record<string, unknown> = {
    step_id: r.stepId,
    label: r.label,
    toast: r.toast,
    changed: changedOutput(r.changed),
    again: false,
    ...more?.made(r.made),
  };
  return { result: answerOf([stepDoneText(r.stepId !== null)], out), step: r.stepId, ids: changedIds(r.changed) };
}

/**
 * [AGENT-17] [AGENT-27] A write's call, its errors answered: an error of the operation (`CoreError`, the caller's: nothing
 * written) as a refusal of its input; a write storage reports as failed as one that may not have been stored; any other
 * error is the service's (thrown, logged by its kind).
 */
export async function answered(write: () => Promise<ToolAnswer>): Promise<ToolAnswer> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof CoreError) return refusalAnswer({ kind: 'refused', reason: 'input', text: error.message });
    if (error instanceof StorageWriteError)
      return refusalAnswer({ kind: 'refused', reason: 'storage', text: MAY_NOT_BE_STORED_TEXT });
    throw error;
  }
}

/** Why a write was refused, as the audit log keeps it: a check's or step's reason, or storage's failure. */
export type WriteRefusal = RefusalReason | 'storage';

/** [AGENT-03] Every write tool's hints but `destructiveHint`, which each sets: it writes, only the account. */
export const writeHints = (destructive: boolean) =>
  ({ readOnlyHint: false, destructiveHint: destructive, idempotentHint: false, openWorldHint: false }) as const;

/** [DATA-68] What a name a tool takes may hold, as its schema says it. */
export const ONE_LINE_TEXT = 'Stored on one line: a line break or tab in it becomes a space.';

/** [AGENT-27] A write tool: its definition, and its call through core's runner given the arguments its schema took. */
export interface WriteTool<I extends z.ZodObject> {
  definition: ToolDefinition & { input: I };
  /** `allowed`: the tasks and bytes the person allowed this call past the ceiling, when they were asked ([AGENT-30], [AGENT-45]). */
  write: (args: z.infer<I>, call: { token: TokenEntry; runner: AgentRunner; allowed?: Counted }) => Promise<ToolAnswer>;
}

/** [AGENT-27] What a step tool's write calls: its step, and its dry run for a tool with one, its name given once. */
export interface StepCall<T extends StepToolName> {
  step: (input: AgentStepInput<T>) => Promise<StepResult>;
  preview: T extends PreviewToolName ? (input: PreviewInput<T>) => Promise<PreviewResult<T>> : never;
}

/** What a schema takes, `request_id` aside: a step tool's input to its step. */
type Taken<I extends z.ZodObject> = Omit<z.infer<I>, 'request_id'>;

/**
 * [AGENT-27] Whether schema `I` takes exactly tool `T`'s step input (the same fields, each assignable): `[]` when it
 * does, else a further argument no call can give, so a tool made with another tool's schema doesn't compile.
 */
type TakesStepInput<T extends StepToolName, I extends z.ZodObject> = [keyof Taken<I>] extends [keyof AgentStepInput<T>]
  ? [keyof AgentStepInput<T>] extends [keyof Taken<I>]
    ? Taken<I> extends AgentStepInput<T>
      ? []
      : [schemaIsNotThisToolsInput: never]
    : [schemaIsNotThisToolsInput: never]
  : [schemaIsNotThisToolsInput: never];

/**
 * [AGENT-03] [AGENT-27] A write tool whose call is a step of core's: named once, for its definition and its call. Its
 * write answers the step in the app's words (`stepAnswer`) unless given its own; `request_id` is taken from its input.
 */
export function stepTool<T extends StepToolName, I extends z.ZodObject>(
  name: T,
  definition: Omit<ToolDefinition, 'tool'> & { input: I },
  ...exact: TakesStepInput<T, I>
): WriteTool<I>;
export function stepTool<T extends StepToolName, I extends z.ZodObject>(
  name: T,
  definition: Omit<ToolDefinition, 'tool'> & { input: I },
  write: (args: z.infer<I>, call: StepCall<T>) => Promise<ToolAnswer>,
): WriteTool<I>;
export function stepTool<T extends StepToolName, I extends z.ZodObject>(
  name: T,
  definition: Omit<ToolDefinition, 'tool'> & { input: I },
  write?: (args: z.infer<I>, call: StepCall<T>) => Promise<ToolAnswer>,
): WriteTool<I> {
  return {
    definition: { ...definition, tool: agentToolNamed(name) },
    write: (args, { token, runner, allowed }) => {
      const as = agentTokenOf(token);
      const call = {
        step: (input: AgentStepInput<T>) =>
          runner.step(as, stepRequest(name, (args as { request_id?: string }).request_id, allowed), input),
        // only a tool with a dry run is given one (`StepCall`'s type)
        preview: ((input: PreviewInput<PreviewToolName>) =>
          runner.preview(as, name as PreviewToolName, input)) as StepCall<T>['preview'],
      };
      if (write) return write(args, call);
      // a tool's schema is held to its step's input both ways by its type test (writes/*.test.ts)
      const { request_id: _id, ...input } = args as { request_id?: string };
      return call.step(input as AgentStepInput<T>).then((r) => stepAnswer(r));
    },
  };
}

/** [AGENT-03] A write tool as the service serves it, over the replica's runner; its errors answered (`answered`). */
export function servedWrite<I extends z.ZodObject>(tool: WriteTool<I>, deps: { runner: AgentRunner }): ServedTool {
  return {
    definition: tool.definition,
    // the service checked the arguments against `input`
    answer: (args, token, o = {}) =>
      answered(() =>
        tool.write(args as z.infer<I>, {
          token,
          runner: deps.runner,
          ...(o.allowed === undefined ? {} : { allowed: o.allowed }),
        }),
      ),
  };
}
