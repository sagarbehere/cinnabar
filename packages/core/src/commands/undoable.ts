// The one way a command changes data: a transaction recorded as one undo step ([CMD-15], [CMD-16]).
import { inTx, type ChangeSet, type Completion, type Tx } from '../tx';
import type { RunContext } from './registry';

/**
 * Runs a transaction over the selection and records it as one undo step ([CMD-16]). `label` may be worked out from
 * the step once it ran: what its end did ([DATA-58]: a completion's toast reads `set.completions`, E-01), or what the
 * work found (an import's counts).
 */
export async function undoable(ctx: RunContext, label: string | ((set: ChangeSet) => string), fn: (tx: Tx) => Promise<void>): Promise<void> {
  const set = await inTx(ctx.core, fn);
  const text = typeof label === 'string' ? label : label(set);
  ctx.undo.push({ label: text, set });
  if (!set.forward.length) return;
  ctx.notify({ type: 'undoable', label: text });
  // [UI-104] ADR 204 decision 20: from here, so every command that completes says how a series moved (a drop too: B-133)
  const selected = new Set(ctx.selection);
  const asked = set.completions.filter((c) => selected.has(c.id));
  if (asked.some((c) => SERIES_OUTCOMES.has(c.outcome))) ctx.notify({ type: 'series', asked, others: set.completions.length - asked.length });
}

/** [UI-104] The outcomes a toast words as a series': moved on, its last, or without its anchor's own date. */
const SERIES_OUTCOMES: ReadonlySet<Completion['outcome']> = new Set(['advanced', 'ended', 'inert']);
