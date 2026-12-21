// ADR 250 decision 14 ([AGENT-27]): a write call's checks before its operation, in their order, and the refusals every
// check and step answers with. Each refusal writes nothing and keeps no answer.
import type { CoreContext } from '../context';
import type { StaleField } from '../operations/if-unchanged';
import type { CeilingRefusal } from './ceiling';
import { presetRefusal, type AgentTool } from './presets';
import { homeZoneRefusal } from './reads';
import { storedAnswer, type StoredAnswer } from './retry';

/** [AGENT-27] A token as the runner needs it: its random id (its rows' key), its name (its label), preset and ceiling. */
export interface AgentToken {
  id: string;
  name: string;
  /** As stored: `presetRefusal` reads it, refusing everything for a preset it can't read. */
  preset: unknown;
  ceiling: number;
}

/** [AGENT-27] Why a call wrote nothing, as the audit log and the answer name it. */
export type RefusalReason = 'preset' | 'home-zone' | 'request' | 'input' | 'choice' | 'stale' | 'newer' | 'ceiling';

/** [AGENT-27] Why a call wrote nothing: a check or its step refused it, in words for the model and the person. */
export interface StepRefusal {
  kind: 'refused';
  reason: RefusalReason;
  text: string;
  /** [AGENT-30] The ceiling's numbers. */
  ceiling?: CeilingRefusal;
  /** [AGENT-04] A choice needed: the tasks it is about (open subtasks, …), so the model can name them. */
  ids?: readonly string[];
  /** [AGENT-23] Each field that changed since it was read, with its value now. */
  stale?: readonly StaleField[];
}

/** [AGENT-27] A refusal, with what the model needs to act on it. */
export const refused = (
  reason: RefusalReason,
  text: string,
  more: Omit<StepRefusal, 'kind' | 'reason' | 'text'> = {},
): StepRefusal => ({ kind: 'refused', reason, text, ...more });

/**
 * [AGENT-27] Whether a step's result is its refusal, by the refusal's own tag: never by a key being there, as other
 * results carry a `kind` of their own (`{ kind: 'completed' }`).
 */
export const isRefusal = <T>(x: T | StepRefusal): x is StepRefusal =>
  typeof x === 'object' && x !== null && (x as { kind?: unknown }).kind === 'refused';

/** [AGENT-26] A call answered again: a retry's stored answer. */
export interface Answered {
  kind: 'answered';
  answer: StoredAnswer;
}

/**
 * [AGENT-27] [AGENT-28] [AGENT-15] A write call's first checks, in their order, each refusing with nothing written: the
 * token's preset, the home time zone (`zone` the one the agent's turn runs in), then a retry's stored answer (another
 * tool's `request_id` refused). Null: go on.
 */
export async function firstChecks(
  ctx: CoreContext,
  call: { token: AgentToken; tool: AgentTool; requestId?: string | undefined; zone: string | null },
): Promise<StepRefusal | Answered | null> {
  const preset = presetRefusal(call.token.preset, call.tool);
  if (preset !== null) return refused('preset', preset);
  const zone = homeZoneRefusal(call.tool, call.zone);
  if (zone !== null) return refused('home-zone', zone);
  if (call.requestId === undefined) return null;
  const answer = await storedAnswer(ctx, call.token.id, call.requestId);
  if (answer?.kind === 'answer' && answer.tool !== call.tool.name)
    return refused('request', `This request_id was used for ${answer.tool}.`);
  return answer ? { kind: 'answered', answer } : null;
}
