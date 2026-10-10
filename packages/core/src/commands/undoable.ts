// The one way a command changes data: a transaction recorded as one undo step ([CMD-15], [CMD-16]).
import { inTx } from '../tasks';
import type { Tx } from '../tx';
import type { RunContext } from './registry';

/**
 * Runs a transaction over the selection and records it as one undo step ([CMD-16]). `label` may be
 * worked out after the transaction ran, when it names what the work found (an import's counts).
 */
export async function undoable(ctx: RunContext, label: string | (() => string), fn: (tx: Tx) => Promise<void>): Promise<void> {
  const set = await inTx(ctx.core, fn);
  const text = typeof label === 'string' ? label : label();
  ctx.undo.push({ label: text, set });
  if (set.forward.length) ctx.notify({ type: 'undoable', label: text });
}
