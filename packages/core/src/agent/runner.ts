// ADR 250 decisions 14 and 16: the agent's runner. The agent is a device of its own, on its own replica, so it runs as an
// app does: one serial queue for everything that reads or changes the account ([CMD-47]), and after each change it hears,
// its own or sync's, the repairs in a job of their own ([SYNC-03]), with core's queue and change tracker. While the
// account holds data from a newer version, it repairs nothing (decision 11 a).
import type { LocalMutation } from '@cinnabar/storage/adapter';
import { REPAIR_DEVICE } from '../app-info';
import type { DeepReadonly } from '../commit-hook';
import { trackChanges } from '../change-tracker';
import { describeLabel, type AgentStep, type LabelledStep } from '../commands/describe-step';
import { deviceClock } from '../clock';
import type { CoreContext, CoreOptions } from '../context';
import { agentLabel } from '../device';
import { maintenance, NO_REPAIRS, type MaintenanceReport } from '../maintenance';
import { loadSchema, type Schema } from '../query';
import { createSerialQueue, type JobName } from '../serial-queue';
import { inTx, type ChangeSet, type Tx } from '../tx';
import { homeTimeZone } from '../settings';
import { createContext } from '../wiring';
import {
  ceilingRefusal,
  ceilingText,
  ceilingUsed,
  doneRow,
  staleDoneRows,
  stepBytes,
  stepCount,
  type CeilingRefusal,
  type Counted,
} from './ceiling';
import { accountIsNewer, NEWER_DATA_TEXT, newerValuesIn } from './gate';
import { firstChecks, refused, type AgentToken, type StepRefusal } from './checks';
import { homeZoneRefusal } from './reads';
import { agentToolNamed, findAgentTool, type AgentTool } from './presets';
import {
  answerRow,
  answersPastLimits,
  answerText,
  readKeptStep,
  readKeptUndo,
  type KeptStep,
  type KeptUndo,
} from './retry';
import {
  AGENT_PREVIEWS,
  AGENT_STEPS,
  touchedIds,
  type AgentStepOf,
  type PreviewInput,
  type PreviewResult,
  type PreviewToolName,
  type StepInput,
  type StepTable,
} from './steps';
import { undoCountProblem, undoSteps } from './undo';
import { listSteps, pruneSteps, stepBody, stepRow, type StoredStep } from './undo-list';

/** [AGENT-20] The repairs, unless the account holds newer data, which no repair of this version may rewrite (decision 11 a). */
async function agentRepairs(ctx: CoreContext): Promise<MaintenanceReport> {
  return (await accountIsNewer(ctx)).length ? NO_REPAIRS : maintenance(ctx);
}

export type { AgentToken, StepRefusal } from './checks';

/** [AGENT-27] A write call: its tool's name, its `request_id` if it gave one, and whether the person allowed it past the ceiling. */
interface AgentRequest<T extends string = string> {
  tool: T;
  requestId?: string | undefined;
  /** [AGENT-30] [AGENT-45] What the person allowed this call past the ceiling: the tasks and bytes it counted when they were asked. */
  allowed?: Counted | undefined;
}

/**
 * [AGENT-27] A call's outcome: done (with its change set; `stepId` null when it wrote nothing), answered again for a
 * retry (`kept` null when its answer can't be read), or refused.
 */
export type StepResult =
  | ({
      kind: 'done';
      set: ChangeSet;
      /** [AGENT-30] What it counted toward its token's ceiling: its tasks, one for a step that changes no task. */
      tasks: number;
      /** [AGENT-45] The bytes it counted: its changes' and their undo's. */
      bytes: number;
      completions: ChangeSet['completions'];
      /** What its step returned: what its words, and its answer's own fields (what `create_task` read), are made from. */
      made: AgentStep;
    } & KeptStep)
  | { kind: 'answered'; kept: KeptStep | null }
  | StepRefusal;

/** [AGENT-28] The `undo` tool, which `runner.undo` always checks the preset for. */
const UNDO = agentToolNamed('undo');

/** A refusal thrown from the commit hook, so the step writes nothing (`CommitWith`). */
class Refused extends Error {
  constructor(readonly refusal: StepRefusal) {
    super(refusal.text);
  }
}

export interface AgentRunner<S extends StepTable = typeof AGENT_STEPS> {
  /**
   * [AGENT-20] Hears every change from here on, and queues the start's repairs (ADR 181) behind a read of the home time
   * zone ([AGENT-15]); the service calls it once.
   */
  start: () => void;
  /** [AGENT-15] The home time zone the agent's clock is in, as last read; null while the account has none. */
  zone: () => string | null;
  /** [AGENT-20] Runs a read in its turn on the agent's queue (`name` for a failure's report), so it never sees a repair half done. */
  read: <T, N extends string>(job: (ctx: CoreContext) => Promise<T>, name: JobName<N>) => Promise<T>;
  /** Resolves once every job queued so far, and those they posted, has settled. */
  settled: () => Promise<void>;
  /**
   * [AGENT-27] Runs one write call as one step, in its turn: its tool's step (`AGENT_STEPS`) with `input` in one `Tx`. A
   * refusal of the step writes nothing and keeps nothing; an error of its operation is the caller's (likewise).
   */
  step: <T extends keyof S & string>(
    token: AgentToken,
    request: AgentRequest<T>,
    input: StepInput<S, T>,
  ) => Promise<StepResult>;
  /**
   * [AGENT-27] A tool's `dry_run` (`AGENT_PREVIEWS`), in its turn: its preset and the home time zone checked, then what
   * the call would read, writing nothing and keeping nothing.
   */
  preview: <T extends PreviewToolName>(token: AgentToken, tool: T, input: PreviewInput<T>) => Promise<PreviewResult<T>>;
  /**
   * [AGENT-28] `undo`: takes back the token's last `n` steps (`undoSteps`), or, with `dryRun`, lists them without
   * writing. Checked for its preset and a retry's answer, never for newer data: it writes back only what the agent wrote.
   */
  undo: (
    token: AgentToken,
    request: Omit<AgentRequest, 'tool' | 'allowed'>,
    o?: { n?: number; dryRun?: boolean },
  ) => Promise<UndoResult>;
  /**
   * [AGENT-28] The person's undo of a token's steps, from the agent's machine (`cinnabar-agent undo`): as `undo`, without
   * the preset's check or a `request_id` (no answer kept); the home time zone still needed ([AGENT-15]).
   */
  undoForPerson: (token: AgentToken, o?: { n?: number; dryRun?: boolean }) => Promise<PersonUndoResult>;
}

/**
 * [AGENT-28] [AGENT-15] The person's undo's one check before it: the person on the agent's machine is no client (no
 * preset, no request_id), but the home time zone is still needed.
 */
function personChecks(call: Call): StepRefusal | null {
  const zone = homeZoneRefusal(UNDO, call.zone);
  return zone === null ? null : refused('home-zone', zone);
}

/** [AGENT-28] How many steps an undo takes back, and whether it only lists them. */
type UndoOptions = { n?: number; dryRun?: boolean };

/** [AGENT-28] What an `undo` call did: a line per step it reached; the steps it would take back; answered; refused. */
export type UndoResult =
  | ({ kind: 'undone' } & KeptUndo)
  | { kind: 'preview'; steps: { label: string | null; kind: StoredStep['kind'] }[] }
  | { kind: 'answered'; kept: KeptUndo | null }
  | StepRefusal;

/** [AGENT-28] What the person's undo did: as `undo`'s, never answered again (it keeps no answer). */
export type PersonUndoResult = Exclude<UndoResult, { kind: 'answered' }>;

/** [AGENT-20] The runner's own line for a job that failed (its job named in `about`). */
export const JOB_FAILED_LINE = 'An agent job failed.';
/** [AGENT-27] The runner's own line for a committed step whose answer couldn't be kept for its retry (its tool named). */
export const ANSWER_NOT_KEPT_LINE = 'The agent couldn’t keep a step’s answer for its retry.';

/**
 * [AGENT-20] [AGENT-27] A line the runner reports of its own: one of its lines, with what it is about in code words (a
 * job's name, a tool's), so nothing in it can quote task text ([SYNC-09]).
 */
type RunnerLine =
  { line: typeof JOB_FAILED_LINE; job: string } | { line: typeof ANSWER_NOT_KEPT_LINE; tool: AgentTool['name'] };

/**
 * [AGENT-20] [AGENT-27] Where the runner reports its own lines, with the error itself, which the machine names by its
 * kind, never its message. Apart from core's logger, whose warnings may quote task text.
 */
export type RunnerReport = (line: RunnerLine, error: unknown) => void;

/**
 * [AGENT-20] The agent's runner over `o.storage`: its queue, with its own lines reported through `report`, and its
 * change tracker. Its own context writes only repairs, which sign `repair` (`maintenance`).
 */
export function createAgentRunner<S extends StepTable = typeof AGENT_STEPS>(
  machine: Omit<CoreOptions, 'device' | 'ids'> & {
    /** [AGENT-20] [AGENT-27] Where the runner's own lines go: a failed job, an answer it couldn't keep. */
    report: RunnerReport;
    /** The write tools' steps: core's, or a test's. */
    steps?: S;
  },
): AgentRunner<S> {
  const steps: StepTable = machine.steps ?? AGENT_STEPS;
  let home: string | null = null;
  // [AGENT-15] the agent's clock: the home time zone's once the account has one, else the machine's (its repairs only:
  // every tool reading tasks refuses until one is set), with the machine's now
  const o = { ...machine, clock: deviceClock(() => home ?? machine.clock.timeZone, machine.clock.now) };
  const base = createContext({ ...o, device: REPAIR_DEVICE });
  const readZone = async () => void (home = await homeTimeZone(base));
  const queue = createSerialQueue({
    report: (error, job) => machine.report({ line: JOB_FAILED_LINE, job }, error),
  });
  const tracker = trackChanges({
    post: queue.post,
    refresh: async () => {}, // the agent shows nothing: a change is only repaired after
    maintenance: () => agentRepairs(base),
    // [AGENT-15] a change may bring the home time zone: read before its repairs, which run in it
    wrap: async (job) => {
      await readZone();
      await job();
    },
  });
  /** A context per request, made whole: its writer of decisions signs with the token's label ([AGENT-06]). */
  const as = (token: AgentToken) => createContext({ ...o, device: agentLabel(token.name) });
  /** [AGENT-28] An undo's call, by a client's tool or by the person on the agent's machine, as the token. */
  const undoCall = (token: AgentToken, request: Call['request']): Call => ({
    token,
    tool: UNDO,
    request,
    zone: home,
    report: machine.report,
  });
  return {
    start: () => {
      queue.post(readZone, 'Read the home time zone');
      tracker.start((listener) => o.storage.onChange(listener));
    },
    zone: () => home,
    read: (job, name) => queue.enqueueOrThrow(() => job(base), name),
    settled: queue.settled,
    step: (token, request, input) =>
      queue.enqueueOrThrow(() => {
        const ctx = as(token);
        const step = steps[request.tool] as AgentStepOf<typeof input> | undefined;
        const tool = findAgentTool(request.tool); // a test's table may name any tool
        if (!step || !tool) throw new Error(`${String(request.tool)} is no write tool.`);
        const call = { token, tool, request, zone: home, report: machine.report };
        return runStep(ctx, call, (tx, c, schema) => step(tx, c, schema, input));
      }, 'An agent’s step'),
    preview: (token, tool, input) =>
      queue.enqueueOrThrow(() => runPreview(as(token), { token, tool, zone: home }, input), 'An agent’s dry run'),
    undo: (token, request, u = {}) =>
      queue.enqueueOrThrow(() => runUndo(as(token), undoCall(token, request), u, 'tool'), 'An agent’s undo'),
    undoForPerson: (token, u = {}) =>
      queue.enqueueOrThrow(() => runUndo(as(token), undoCall(token, {}), u, 'person'), 'The person’s undo'),
  };
}

/** [AGENT-27] A call as its checks read it: its token, its tool, its request, and the zone its turn runs in. */
interface Call {
  token: AgentToken;
  tool: AgentTool;
  request: Omit<AgentRequest, 'tool'>;
  zone: string | null;
  /** [AGENT-27] Where a lost answer is reported. */
  report: RunnerReport;
}

/** [AGENT-27] A `dry_run`: its preset and the home time zone checked (no request: no retry), then what the call would read. */
async function runPreview<T extends keyof typeof AGENT_PREVIEWS>(
  ctx: CoreContext,
  call: { token: AgentToken; tool: T; zone: string | null },
  input: Parameters<(typeof AGENT_PREVIEWS)[T]>[2],
): Promise<Awaited<ReturnType<(typeof AGENT_PREVIEWS)[T]>> | StepRefusal> {
  const stop = await firstChecks(ctx, { ...call, tool: agentToolNamed(call.tool) });
  if (stop?.kind === 'refused') return stop;
  // one entry's own input and answer: TypeScript can't follow `tool` through the table's index
  const preview = AGENT_PREVIEWS[call.tool] as (c: CoreContext, s: Schema, i: typeof input) => Promise<never>;
  return preview(ctx, await loadSchema(ctx), input);
}

/** [AGENT-28] An `undo` call: its checks, then the steps taken back (or listed), its answer kept after the last commit. */
function runUndo(ctx: CoreContext, call: Call, o: UndoOptions, by: 'tool'): Promise<UndoResult>;
/** The person's: no request_id, so never a retry's answer. */
function runUndo(ctx: CoreContext, call: Call, o: UndoOptions, by: 'person'): Promise<PersonUndoResult>;
async function runUndo(ctx: CoreContext, call: Call, o: UndoOptions, by: 'tool' | 'person'): Promise<UndoResult> {
  const { token, request } = call;
  const n = o.n ?? 1;
  const nProblem = undoCountProblem(n);
  if (nProblem) return refused('input', nProblem);
  const stop = by === 'person' ? personChecks(call) : await firstChecks(ctx, { ...call, requestId: request.requestId });
  if (stop?.kind === 'answered') return { kind: 'answered', kept: readKeptUndo(stop.answer) };
  if (stop) return stop;
  if (o.dryRun) return { kind: 'preview', steps: wouldUndo(await listSteps(ctx, token.id, n)) };
  const { doneId, ...undone } = await undoSteps(ctx, token.id, { n, requestId: request.requestId });
  if (doneId !== null) await keepAnswer(ctx, { token: token.id, doneId, tool: call.tool.name }, undone, call.report);
  return { kind: 'undone', ...undone };
}

/**
 * [AGENT-28] What `dry_run` lists: the steps the call would reach, newest first, ending at the first it would stop at
 * (a newer step, or one that can't be read).
 */
function wouldUndo(steps: readonly StoredStep[]): { label: string | null; kind: StoredStep['kind'] }[] {
  const end = steps.findIndex((s) => s.kind !== 'step');
  return steps
    .slice(0, end < 0 ? steps.length : end + 1)
    .map((s) => ({ label: s.kind === 'step' ? s.label : null, kind: s.kind }));
}

/**
 * [AGENT-25] [AGENT-26] [AGENT-30] The local rows a step's commit carries: its row in the undo list and the list's
 * pruning, when it wrote; the stale counts' pruning; its count and `request_id` (its answer comes after the commit),
 * unless it changed no task and gave no `request_id`.
 */
async function localRows(
  ctx: CoreContext,
  s: { token: AgentToken; request: Call['request']; label: string; counted: Counted },
  seen: DeepReadonly<ChangeSet>,
): Promise<{ rows: LocalMutation[]; stepId: string | null; doneId: string | null }> {
  const rows: LocalMutation[] = [];
  let stepId: string | null = null;
  if (seen.forward.length) {
    const body = stepBody(s.label, seen);
    const row = await stepRow(ctx, s.token.id, body);
    stepId = row.id;
    rows.push(row, ...(await pruneSteps(ctx, s.token.id, body)));
  }
  rows.push(...(await staleDoneRows(ctx)));
  const { requestId } = s.request;
  if (!s.counted.tasks && requestId === undefined) return { rows, stepId, doneId: null };
  const done = doneRow(ctx, s.token.id, s.counted, requestId === undefined ? undefined : { requestId, text: null });
  return { rows: [...rows, done], stepId, doneId: done.id };
}

/**
 * [AGENT-30] [AGENT-45] What a step counts toward its token's ceiling, tasks and bytes (a step that writes nothing adds
 * nothing), and whether that takes the token past it, read with the step's change set before it commits.
 */
async function ceilingCheck(
  ctx: CoreContext,
  schema: Schema,
  call: { token: AgentToken; request: Call['request'] },
  seen: DeepReadonly<ChangeSet>,
): Promise<{ step: Counted; over: CeilingRefusal | null }> {
  const counted = await stepCount(ctx, schema, seen);
  const step = { tasks: counted.count, bytes: counted.count ? stepBytes(ctx, seen) : 0 };
  const over = ceilingRefusal({
    used: await ceilingUsed(ctx, call.token.id),
    step,
    noTask: counted.noTask,
    ceiling: call.token.ceiling,
    allowed: call.request.allowed,
  });
  return { step, over };
}

/**
 * [AGENT-27] One step: the checks, the operation, then, before its commit, what needs its change set (newer values in
 * what it touches, newer data come since, the ceiling) and the local rows that join its commit: its row in the undo list
 * (when it wrote), the count and `request_id` (when there is one), the lists' pruning. Its answer is written just after:
 * its words may read what it stored. If that write fails, the step stands and its retry answers `ALREADY_DONE`.
 */
async function runStep(
  ctx: CoreContext,
  call: Call,
  op: (tx: Tx, ctx: CoreContext, schema: Schema) => Promise<AgentStep | StepRefusal>,
): Promise<StepResult> {
  const { token, request } = call;
  const stop = await firstChecks(ctx, { ...call, requestId: request.requestId });
  if (stop?.kind === 'answered') return { kind: 'answered', kept: readKeptStep(stop.answer) };
  if (stop) return stop;
  if ((await accountIsNewer(ctx)).length) return refused('newer', NEWER_DATA_TEXT); // [AGENT-21], before the operation
  const schema = await loadSchema(ctx);
  let made: AgentStep | undefined;
  let words: LabelledStep | undefined;
  let tasks = 0;
  let bytes = 0;
  let stepId: string | null = null;
  let doneId: string | null = null;
  let set: ChangeSet;
  try {
    set = await inTx(
      ctx,
      async (tx) => {
        const out = await op(tx, ctx, schema);
        if (out.kind === 'refused') throw new Refused(out); // [AGENT-04] [AGENT-23] a choice or a stale field: nothing written
        made = out;
      },
      {
        commitWith: async (seen) => {
          if ((await accountIsNewer(ctx)).length || (await newerValuesIn(ctx, seen)).length)
            throw new Refused(refused('newer', NEWER_DATA_TEXT)); // decision 11: a newer change may have come meanwhile
          const { step, over } = await ceilingCheck(ctx, schema, { token, request }, seen);
          ({ tasks, bytes } = step);
          words = await describeLabel(ctx, schema, made as AgentStep, seen); // `op` has run: the hook follows it
          // [AGENT-30] the label goes with the refusal: the person's question names what they would allow
          if (over)
            throw new Refused(
              refused('ceiling', ceilingText(over, token.ceiling), { ceiling: { ...over, label: words.label } }),
            );
          const local = await localRows(ctx, { token, request, label: words.label, counted: step }, seen);
          ({ stepId, doneId } = local);
          return local.rows;
        },
      },
    );
  } catch (e) {
    if (e instanceof Refused) return e.refusal;
    throw e;
  }
  const label = (words as LabelledStep).label;
  const answer: KeptStep = { stepId, label, toast: await (words as LabelledStep).toast(set), changed: touchedIds(set) };
  if (doneId !== null) await keepAnswer(ctx, { token: token.id, doneId, tool: call.tool.name }, answer, call.report);
  return { kind: 'done', set, tasks, bytes, completions: set.completions, made: made as AgentStep, ...answer };
}

/** [AGENT-26] [AGENT-27] A committed step's answer, for its retry; a failure is logged, the step standing (`ALREADY_DONE`). */
async function keepAnswer(
  ctx: CoreContext,
  kept: { token: string; doneId: string; tool: AgentTool['name'] },
  answer: KeptStep | KeptUndo,
  report: RunnerReport,
): Promise<void> {
  const { token, doneId, tool } = kept;
  try {
    await ctx.storage.mutate([
      answerRow(doneId, tool, answer),
      ...(await answersPastLimits(ctx, token, answerText(tool, answer))),
    ]);
  } catch (error) {
    // the step stands; its retry answers that it was done, without its words
    report({ line: ANSWER_NOT_KEPT_LINE, tool }, error);
  }
}
