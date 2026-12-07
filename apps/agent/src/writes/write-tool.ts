// [AGENT-27] [AGENT-24] [AGENT-17] ADR 250 decisions 5 and 14: what every write tool shares. Its call goes to core's
// runner by the tool's name and input: `apps/agent` names no operation. Its answer is the step's words as the
// app shows them, in the person's data, after a line of the agent's own; a refusal is a result the model can act on
// (`isError`), never a protocol error; a write storage reports as failed says it may not have been stored.
import { CoreError } from '@cinnabar/core';
import {
  ALREADY_DONE,
  ANSWERED_AGAIN_TEXT,
  MAY_NOT_BE_STORED_TEXT,
  stepDoneText,
  touchedIds,
  type AgentRunner,
  type AgentToken,
  type RefusalReason,
  type StepRefusal,
  type StepResult,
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

/** [AGENT-24] What a step's answer holds, as its output schema describes it. */
const STEP_OUTPUT = {
  step_id: z.string().nullable().describe('The step in this token’s undo list; null when nothing needed changing.'),
  label: z.string().nullable().describe('The step’s label, as its undo list keeps it.'),
  toast: z
    .object({ message: z.string(), undo: z.boolean() })
    .nullable()
    .describe('What the app shows for the same change, and whether it offers Undo.'),
  changed: z
    .object({ tasks: z.array(z.string()), views: z.array(z.string()) })
    .describe('The ids of the tasks and views the step wrote.'),
  again: z.boolean().describe('Whether this is a retry’s answer, kept from the first call.'),
};
type StepOutput = z.infer<z.ZodObject<typeof STEP_OUTPUT>>;

/** [AGENT-29] [AGENT-30] A token as core's runner reads it. */
export const agentTokenOf = (t: TokenEntry): AgentToken => ({
  id: t.id,
  name: t.name,
  preset: t.preset,
  ceiling: t.ceiling,
});

/** [AGENT-27] A refusal as the model reads it: its words, then what it needs to act (ids, stale fields) as the person's data. */
export function refusalAnswer(r: Omit<StepRefusal, 'reason'> & { reason: WriteRefusal }): ToolAnswer {
  const data = {
    refused: r.reason,
    ...(r.ids ? { ids: [...r.ids] } : {}),
    ...(r.stale ? { stale: r.stale.map((s) => ({ ...s })) } : {}),
    ...(r.ceiling ? { ceiling: r.ceiling } : {}),
  };
  return { result: { ...answerOf([r.text], data), isError: true }, refused: r.reason, ids: [...(r.ids ?? [])] };
}

/** [AGENT-26] What a step keeps for its retry (core's `StepAnswer`), as read back: any part it can't read is none. */
const keptStep = z.object({
  stepId: z.string().nullable().catch(null),
  label: z.string().nullable().catch(null),
  toast: STEP_OUTPUT.toast.catch(null),
});

/** [AGENT-26] A retry's kept answer: the first call's words (the ids it wrote aren't kept), or "already done" alone. */
function answeredAgain(answer: Extract<StepResult, { kind: 'answered' }>['answer']): ToolAnswer {
  const empty: StepOutput = { step_id: null, label: null, toast: null, changed: { tasks: [], views: [] }, again: true };
  if (answer.kind === 'unreadable') return { result: answerOf([ANSWERED_AGAIN_TEXT, ALREADY_DONE], empty) };
  const kept = keptStep.safeParse(answer.value);
  if (!kept.success) return { result: answerOf([ANSWERED_AGAIN_TEXT, ALREADY_DONE], empty) };
  const out: StepOutput = { ...empty, step_id: kept.data.stepId, label: kept.data.label, toast: kept.data.toast };
  return { result: answerOf([ANSWERED_AGAIN_TEXT], out), step: out.step_id };
}

/** [AGENT-24] [AGENT-27] A step's result as the tool answers it, with the ids and step the audit log records. */
export function stepAnswer(r: StepResult): ToolAnswer {
  if (r.kind === 'refused') return refusalAnswer(r);
  if (r.kind === 'answered') return answeredAgain(r.answer);
  const changed = touchedIds(r.set);
  const out: StepOutput = { step_id: r.stepId, label: r.label, toast: r.toast, changed, again: false };
  return {
    result: answerOf([stepDoneText(r.stepId !== null)], out),
    step: r.stepId,
    ids: [...changed.tasks, ...changed.views],
  };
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

/** [AGENT-27] A write tool: its definition, and its call through core's runner given the arguments its schema took. */
export interface WriteTool<I extends z.ZodObject> {
  definition: ToolDefinition & { input: I };
  write: (args: z.infer<I>, call: { token: TokenEntry; runner: AgentRunner }) => Promise<ToolAnswer>;
}

/** [AGENT-03] A write tool as the service serves it, over the replica's runner; its errors answered (`answered`). */
export function servedWrite<I extends z.ZodObject>(tool: WriteTool<I>, deps: { runner: AgentRunner }): ServedTool {
  return {
    definition: tool.definition,
    // the service checked the arguments against `input`
    answer: (args, token) => answered(() => tool.write(args as z.infer<I>, { token, runner: deps.runner })),
  };
}
