// The one way a command changes data: a transaction recorded as one undo step ([CMD-15], [CMD-16]).
import { inTx, type ChangeSet, type Tx } from '../tx';
import type { RunContext, SeriesStep } from './registry';
import type { UndoEntry } from './undo';
import { completionSeriesEvent, seriesStepEvent } from './step-events';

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
  // [UI-104] ADR 204 decision 20: from here, so every command that completes says how a series moved (a drop too);
  // [CMD-61] with the step's handle, which the hold follows
  const series = completionSeriesEvent(set, ctx.selection, handle);
  if (series) ctx.notify(series);
}

/**
 * [UI-104] ADR 204 decision 20: a step whose operation returns how its series moved (a set, a skip, a removal), recorded
 * as `undoable` records one, its label from that outcome; the `series` event from here (`seriesStepEvent`: once it wrote
 * something, or a repeat that every task had already), so no command can forget it. Returns the outcome.
 */
export async function undoableSeries<S extends Exclude<SeriesStep, { step: 'completed' }>>(
  ctx: RunContext,
  fn: (tx: Tx) => Promise<S>,
  label: (step: S) => string,
): Promise<S> {
  let step: S | undefined;
  const set = await inTx(ctx.core, async (tx) => void (step = await fn(tx)));
  const out = step as S; // set inside the transaction, which threw if `fn` did
  const series = seriesStepEvent(out, recorded(ctx, label(out), set) !== undefined);
  if (series) ctx.notify(series);
  return out;
}
