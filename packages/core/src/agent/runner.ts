// ADR 250 decisions 14 and 16: the agent's runner. The agent is a device of its own, on its own replica, so it runs as an
// app does: one serial queue for everything that reads or changes the account ([CMD-47]), and after each change it hears,
// its own or sync's, the repairs in a job of their own ([SYNC-03]), with core's queue and change tracker. While the
// account holds data from a newer version, it repairs nothing (decision 11 a).
import { REPAIR_DEVICE } from '../app-info';
import { trackChanges } from '../change-tracker';
import { describeLabel, type AgentStep, type LabelledStep } from '../commands/describe-step';
import type { CommandToast } from '../commands/toast-words';
import type { CoreContext, CoreOptions } from '../context';
import { agentLabel } from '../device';
import { maintenance, NO_REPAIRS, type MaintenanceReport } from '../maintenance';
import { loadSchema, type Schema } from '../query';
import { createSerialQueue } from '../serial-queue';
import { inTx, type ChangeSet, type Tx } from '../tx';
import { createContext } from '../wiring';
import {
  ceilingRefusal,
  ceilingText,
  ceilingUsed,
  doneRow,
  staleDoneRows,
  stepTaskCount,
  type CeilingRefusal,
} from './ceiling';
import { accountIsNewer, NEWER_DATA_TEXT, newerValuesIn } from './gate';
import { presetRefusal, type AgentTool } from './presets';
import { answerRow, answersPastLimits, answerText, storedAnswer, type StoredAnswer } from './retry';
import { undoSteps } from './undo';
import { listSteps, pruneSteps, stepBody, stepRow, type StoredStep } from './undo-list';

/** [AGENT-20] The repairs, unless the account holds newer data, which no repair of this version may rewrite (decision 11 a). */
async function agentRepairs(ctx: CoreContext): Promise<MaintenanceReport> {
  return (await accountIsNewer(ctx)).length ? NO_REPAIRS : maintenance(ctx);
}

/** [AGENT-27] A token as the runner needs it: its random id (its rows' key), its name (its label), preset and ceiling. */
export interface AgentToken {
  id: string;
  name: string;
  /** As stored: `presetRefusal` reads it, refusing everything for a preset it can't read. */
  preset: unknown;
  ceiling: number;
}

/** [AGENT-27] A write call: its tool, its `request_id` if it gave one, and whether the person allowed it past the ceiling. */
interface AgentRequest {
  tool: AgentTool;
  requestId?: string | undefined;
  allowedOnce?: boolean | undefined;
}

/** [AGENT-27] What a call's step did, as its answer keeps it for a retry. */
interface StepAnswer {
  /** Its row in the undo list; null when it wrote nothing, which leaves nothing to undo. */
  stepId: string | null;
  label: string;
  toast: CommandToast | null;
  completions: ChangeSet['completions'];
}

/** [AGENT-27] Why a call wrote nothing: a check refused it, in words for the model and the person. */
interface StepRefusal {
  kind: 'refused';
  reason: 'preset' | 'request' | 'newer' | 'ceiling';
  text: string;
  ceiling?: CeilingRefusal;
}

/** [AGENT-27] A call's outcome: done (with its change set), answered again for a retry, or refused. */
export type StepResult =
  | ({ kind: 'done'; set: ChangeSet; tasks: number } & StepAnswer)
  | { kind: 'answered'; answer: StoredAnswer }
  | StepRefusal;

/** A refusal thrown from the commit hook, so the step writes nothing (`CommitWith`). */
class Refused extends Error {
  constructor(readonly refusal: StepRefusal) {
    super(refusal.text);
  }
}
const refused = (reason: StepRefusal['reason'], text: string, ceiling?: CeilingRefusal): StepRefusal => ({
  kind: 'refused',
  reason,
  text,
  ...(ceiling ? { ceiling } : {}),
});

export interface AgentRunner {
  /** [AGENT-20] Hears every change from here on, and queues the start's repairs (ADR 181); the service calls it once. */
  start: () => void;
  /** Resolves once every job queued so far, and those they posted, has settled. */
  settled: () => Promise<void>;
  /**
   * [AGENT-27] Runs one write call as one step, in its turn: `op` the tool's operation in one `Tx`, returning what its
   * words need. An error of the operation is the caller's (nothing written, no answer kept).
   */
  step: (
    token: AgentToken,
    request: AgentRequest,
    op: (tx: Tx, ctx: CoreContext, schema: Schema) => Promise<AgentStep>,
  ) => Promise<StepResult>;
  /**
   * [AGENT-28] `undo`: takes back the token's last `n` steps (`undoSteps`), or, with `dryRun`, lists them without
   * writing. Checked for its preset and a retry's answer, never for newer data: it writes back only what the agent wrote.
   */
  undo: (token: AgentToken, request: AgentRequest, o?: { n?: number; dryRun?: boolean }) => Promise<UndoResult>;
}

/** [AGENT-28] What an `undo` call did: a line per step it reached; the steps it would take back; answered; refused. */
type UndoResult =
  | { kind: 'undone'; lines: string[] }
  | { kind: 'preview'; steps: { label: string | null; kind: StoredStep['kind'] }[] }
  | { kind: 'answered'; answer: StoredAnswer }
  | StepRefusal;

/**
 * [AGENT-20] The agent's runner over `o.storage`: its queue, with failed jobs reported through the logger by their code
 * words, and its change tracker. Its own context writes only repairs, which sign `repair` (`maintenance`).
 */
export function createAgentRunner(o: Omit<CoreOptions, 'device' | 'ids'>): AgentRunner {
  const base = createContext({ ...o, device: REPAIR_DEVICE });
  const queue = createSerialQueue({
    // code words only: an error's message may hold task text, which the agent never logs ([SYNC-09])
    report: (error, job) =>
      base.logger.warn(`The agent’s job “${job}” failed.`, {
        error: error instanceof Error ? error.name : typeof error,
      }),
  });
  const tracker = trackChanges({
    post: queue.post,
    refresh: async () => {}, // the agent shows nothing: a change is only repaired after
    maintenance: () => agentRepairs(base),
  });
  return {
    start: () => tracker.start((listener) => o.storage.onChange(listener)),
    settled: queue.settled,
    step: (token, request, op) =>
      // a context per request, made whole: its writer of decisions signs with this token's label ([AGENT-06])
      queue.enqueueOrThrow(
        () => runStep(createContext({ ...o, device: agentLabel(token.name) }), token, request, op),
        'An agent’s step',
      ),
    undo: (token, request, u = {}) =>
      queue.enqueueOrThrow(
        () => runUndo(createContext({ ...o, device: agentLabel(token.name) }), token, request, u),
        'An agent’s undo',
      ),
  };
}

/** [AGENT-28] An `undo` call: its checks, then the steps taken back (or listed), its answer kept after the last commit. */
async function runUndo(
  ctx: CoreContext,
  token: AgentToken,
  request: AgentRequest,
  o: { n?: number; dryRun?: boolean },
): Promise<UndoResult> {
  const stop = await before(ctx, token, request, { gated: false });
  if (stop) return stop as UndoResult;
  const n = o.n ?? 1;
  if (o.dryRun)
    return {
      kind: 'preview',
      steps: (await listSteps(ctx, token.id, n)).map((s) => ({
        label: s.kind === 'step' ? s.label : null,
        kind: s.kind,
      })),
    };
  const { lines, doneId } = await undoSteps(ctx, token.id, { n, requestId: request.requestId });
  if (doneId !== null) await keepAnswer(ctx, { token: token.id, doneId, tool: request.tool.name }, { lines });
  return { kind: 'undone', lines };
}

/**
 * [AGENT-27] A step's checks before its operation, cheapest first, each refusing with nothing written: the preset, a
 * retry's stored answer, data from a newer version. Null: run it.
 */
async function before(
  ctx: CoreContext,
  token: AgentToken,
  request: AgentRequest,
  o: { gated: boolean } = { gated: true },
): Promise<StepResult | null> {
  const preset = presetRefusal(token.preset, request.tool);
  if (preset !== null) return refused('preset', preset);
  if (request.requestId !== undefined) {
    const answer = await storedAnswer(ctx, token.id, request.requestId);
    if (answer?.kind === 'answer' && answer.tool !== request.tool.name)
      return refused('request', `This request_id was used for ${answer.tool}.`);
    if (answer) return { kind: 'answered', answer };
  }
  return o.gated && (await accountIsNewer(ctx)).length ? refused('newer', NEWER_DATA_TEXT) : null;
}

/**
 * [AGENT-27] One step: the checks, the operation, then, before its commit, what needs its change set (newer values in
 * what it touches, newer data come since, the ceiling) and the local rows that join its commit: its row in the undo list
 * (when it wrote), the count and `request_id` (when there is one), the lists' pruning. Its answer is written just after:
 * its words may read what it stored. If that write fails, the step stands and its retry answers `ALREADY_DONE`.
 */
async function runStep(
  ctx: CoreContext,
  token: AgentToken,
  request: AgentRequest,
  op: (tx: Tx, ctx: CoreContext, schema: Schema) => Promise<AgentStep>,
): Promise<StepResult> {
  const stop = await before(ctx, token, request);
  if (stop) return stop;
  const schema = await loadSchema(ctx);
  let made: AgentStep | undefined;
  let words: LabelledStep | undefined;
  let tasks = 0;
  let stepId: string | null = null;
  let doneId: string | null = null;
  let set: ChangeSet;
  try {
    set = await inTx(ctx, async (tx) => void (made = await op(tx, ctx, schema)), {
      commitWith: async (seen) => {
        if ((await accountIsNewer(ctx)).length || (await newerValuesIn(ctx, seen)).length)
          throw new Refused(refused('newer', NEWER_DATA_TEXT)); // decision 11: a newer change may have come meanwhile
        tasks = await stepTaskCount(ctx, schema, seen);
        const used = await ceilingUsed(ctx, token.id);
        const over = ceilingRefusal({ used, step: tasks, ceiling: token.ceiling, allowedOnce: !!request.allowedOnce });
        if (over) throw new Refused(refused('ceiling', ceilingText(over, token.ceiling), over));
        words = await describeLabel(ctx, schema, made as AgentStep, seen); // `op` has run: the hook follows it
        const rows = [];
        if (seen.forward.length) {
          const body = stepBody(words.label, seen);
          const row = await stepRow(ctx, token.id, body);
          stepId = row.id;
          rows.push(row, ...(await pruneSteps(ctx, token.id, body)));
        }
        rows.push(...(await staleDoneRows(ctx)));
        if (tasks || request.requestId !== undefined) {
          const done = doneRow(
            ctx,
            token.id,
            tasks,
            request.requestId === undefined ? undefined : { requestId: request.requestId, text: null },
          );
          doneId = done.id;
          rows.push(done);
        }
        return rows;
      },
    });
  } catch (e) {
    if (e instanceof Refused) return e.refusal;
    throw e;
  }
  const label = (words as LabelledStep).label;
  const answer: StepAnswer = {
    stepId,
    label,
    toast: await (words as LabelledStep).toast(set),
    completions: set.completions,
  };
  if (doneId !== null) await keepAnswer(ctx, { token: token.id, doneId, tool: request.tool.name }, answer);
  return { kind: 'done', set, tasks, ...answer };
}

/** [AGENT-26] [AGENT-27] A committed step's answer, for its retry; a failure is logged, the step standing (`ALREADY_DONE`). */
async function keepAnswer(
  ctx: CoreContext,
  kept: { token: string; doneId: string; tool: string },
  answer: StepAnswer | { lines: string[] },
): Promise<void> {
  const { token, doneId, tool } = kept;
  try {
    await ctx.storage.mutate([
      answerRow(doneId, tool, answer),
      ...(await answersPastLimits(ctx, token, answerText(tool, answer))),
    ]);
  } catch (error) {
    // the step stands; its retry answers that it was done, without its words: logged by kind alone ([SYNC-09])
    ctx.logger.warn('The agent couldn’t keep a step’s answer for its retry.', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
