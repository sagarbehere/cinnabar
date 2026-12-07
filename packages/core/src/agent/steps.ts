// ADR 250 decision 14: the agent's write tools as steps: each takes its tool's input, already in the shape its
// schema gives, and runs the core operation the app's command for the same change runs, in the step's `Tx`. Every
// decision a tool makes (what a phrase reads as, a default, a choice needed) is here, so `apps/agent` never names an
// operation: it passes `runner.step` a tool's name and input, and the runner runs the step inside its checks.
import type { AgentStep } from '../commands/describe-step';
import type { CoreContext } from '../context';
import type { Schema } from '../query';
import type { Tx } from '../tx';
import type { StepRefusal } from './checks';

/**
 * [AGENT-27] A tool's step: its operation in the step's `Tx`, returning what its words need, or a refusal (a choice
 * needed, a stale field, an input it can't take), which the runner turns into nothing written and nothing kept.
 */
export type AgentStepOf<I> = (tx: Tx, ctx: CoreContext, schema: Schema, input: I) => Promise<AgentStep | StepRefusal>;

/** A table of steps by tool name: core's (`AGENT_STEPS`), or a test's. */
export type StepTable = Readonly<Record<string, AgentStepOf<never>>>;

/** [AGENT-03] The write tools' steps, by name; each arrives with its tool. */
export const AGENT_STEPS = {} satisfies StepTable;

/** A tool's input, as its step takes it. */
export type StepInput<S extends StepTable, T extends keyof S> = S[T] extends AgentStepOf<infer I> ? I : never;

/** [AGENT-07] The tasks and views a step's rows name, by id, in the order first touched: what the audit log and its answer list. */
export function touchedIds(set: { rows: readonly { table: string; id: string }[] }): {
  tasks: string[];
  views: string[];
} {
  const of = (table: string) => [...new Set(set.rows.filter((r) => r.table === table).map((r) => r.id))];
  return { tasks: of('task'), views: of('view') };
}
