// [DATA-58] The one writer of completions (ADR 200 decision 26): run by `inTx` at the end of every step that recorded
// one (`tx.complete`), it sees the whole step and writes each completion once. Recurring tasks advance here with the
// recurrence engine (unit 7); until then every completion is `done`.
import { CoreError } from './errors';
import { storedTitle } from './query';
import { quotedTitle } from './title-text';
import type { Completion, Tx } from './tx';

/** [DATA-58] The columns only this writer decides for a completed task: a step that wrote one itself is refused (E-13). */
const COMPLETION_COLUMNS = ['status', 'completed_at'] as const;

/**
 * [DATA-58] Writes every completion the step recorded: `status = done` and `completed_at` the step's time ([DATA-07]),
 * each task once, from its row as read ahead. A task whose status or completion time the step already wrote is refused,
 * naming it, before anything is written (E-13, D131).
 */
export async function writeCompletionsTx(tx: Tx): Promise<readonly Completion[]> {
  const ids = tx.completing;
  for (const id of ids) {
    const written = tx.writtenRow('task', id)?.values;
    if (written && COMPLETION_COLUMNS.some((c) => c in written)) {
      throw new CoreError(`Couldn’t complete ${quotedTitle(storedTitle(tx.storedAhead('task', id)?.title))}: this step already changed whether it’s done.`);
    }
  }
  for (const id of ids) await tx.update('task', id, { status: 'done', completed_at: tx.time() });
  return ids.map((id) => ({ id, outcome: 'done' }));
}
