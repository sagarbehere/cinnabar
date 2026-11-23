// The one way a command changes data: a transaction recorded as one undo step ([CMD-15], [CMD-16]).
import { inTx, type ChangeSet, type Completion, type Tx } from '../tx';
import type { RunContext, SeriesStep } from './registry';
import type { UndoEntry } from './undo';
import { completedBy } from './task-words';

/** Records the step and says so; its handle (`UndoStack.push`), none when it wrote nothing (no step, no event). */
function recorded(ctx: RunContext, label: string, set: ChangeSet): UndoEntry | undefined {
  const handle = ctx.undo.push({ label, set });
  if (handle) ctx.notify({ type: 'undoable', label });
  return handle;
}

/**
 * Runs a transaction over the selection and records it as one undo step ([CMD-16]). `label` may be worked out from
 * the step once it ran: what its end did ([DATA-58]: a completion's toast reads `set.completions`, E-01), what the
 * work found (an import's counts), or what the tasks hold now (ADR 229: a value passed down by a new parent).
 */
export async function undoable(
  ctx: RunContext,
  label: string | ((set: ChangeSet) => string | Promise<string>),
  fn: (tx: Tx) => Promise<void>,
): Promise<void> {
  const set = await inTx(ctx.core, fn);
  const handle = recorded(ctx, typeof label === 'string' ? label : await label(set), set);
  if (!handle) return;
  // [UI-104] ADR 204 decision 20: from here, so every command that completes says how a series moved (a drop too: B-133);
  // [CMD-61] with the step's handle, which the hold follows
  const { asked, others } = completedBy(set, ctx.selection); // R-417: as the label splits it
  if (asked.some((c) => SERIES_OUTCOMES.has(c.outcome)))
    ctx.notify({ type: 'series', step: 'completed', asked, others, handle });
}

/** [UI-104] The outcomes a toast words as a series': moved on, its last, or without its anchor's own date. */
const SERIES_OUTCOMES: ReadonlySet<Completion['outcome']> = new Set(['advanced', 'ended', 'inert']);

/**
 * [UI-104] ADR 204 decision 20: a step whose operation returns how its series moved (a set, a skip, a removal), recorded
 * as `undoable` records one, its label from that outcome; the `series` event from here once it wrote something, so no
 * command can forget it. Returns the outcome.
 */
export async function undoableSeries<S extends Exclude<SeriesStep, { step: 'completed' }>>(
  ctx: RunContext,
  fn: (tx: Tx) => Promise<S>,
  label: (step: S) => string,
): Promise<S> {
  let step: S | undefined;
  const set = await inTx(ctx.core, async (tx) => void (step = await fn(tx)));
  const out = step as S; // set inside the transaction, which threw if `fn` did
  if (recorded(ctx, label(out), set) !== undefined && movesASeries(out)) ctx.notify({ type: 'series', ...out });
  return out;
}

/** [UI-104] Whether a step's outcome names a series: a reopening or a deletion only when one of its tasks is, or was, one. */
function movesASeries(step: Exclude<SeriesStep, { step: 'completed' }>): boolean {
  if (step.step === 'reopened') return step.reopened.some((r) => r.series !== null);
  return step.step === 'deleted' ? step.repeating > 0 : true;
}
