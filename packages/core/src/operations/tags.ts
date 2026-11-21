// Domain operations on tags as a set (ADR 038, ADR 077): renaming, merging and deleting a tag on
// every task that has it. Each runs inside the caller's transaction, so a command stays one undo step.
import type { CoreContext } from '../context';
import { tagUsage, tasksWithTag } from '../tags';
import { taskTagId } from '../ids';
import { readAheadTx } from '../chunks';
import { addTagRowTx, normalizeTagOrThrow, removeTagRowTx } from '../task-tags';
import type { Tx } from '../tx';

export type RenamedTag =
  | { renamed: true }
  /** Nothing was written: `into` already exists, on this many tasks outside the Trash, and `merge` wasn't given ([UI-65]). */
  | { needsConfirmation: { into: string; tasks: number } };

/**
 * [UI-65] Renames a tag on every task that has it, those in the Trash included. Views are left
 * alone. Renaming into another tag that some task outside the Trash has merges the two (each task
 * ends up with that tag once), but only when `merge` is true: otherwise nothing is written and the
 * result says so, so a merge is always chosen (ADR 077, R10). A tag only tasks in the Trash have is
 * merged without asking: nobody can see it, and Settings → Tags doesn't list it.
 */
export async function renameTag(
  tx: Tx,
  ctx: CoreContext,
  input: { from: string; to: string; merge?: boolean | undefined },
): Promise<RenamedTag> {
  const next = normalizeTagOrThrow(input.to);
  if (next === input.from) return { renamed: true };
  const into = (await tagUsage(ctx)).find((u) => u.tag === next);
  if (into && input.merge !== true) return { needsConfirmation: { into: next, tasks: into.tasks } };
  const ids = await tasksWithTag(ctx, input.from);
  await readAhead(tx, ctx, ids, [input.from, next]);
  for (const id of ids) {
    await addTagRowTx(tx, ctx, id, next); // [DATA-38] checked there; a task that has it already gains nothing (a merge)
    await removeTagRowTx(tx, ctx, id, input.from);
    await tx.touch('task', id); // [DATA-09] the old tag's row went, so the task changed (review F1 of 63e44a5)
  }
  return { renamed: true };
}

/** [UI-65] Removes a tag from every task that has it, those in the Trash included. */
export async function deleteTag(tx: Tx, ctx: CoreContext, input: { tag: string }): Promise<void> {
  const ids = await tasksWithTag(ctx, input.tag);
  await readAhead(tx, ctx, ids, [input.tag]);
  for (const id of ids) {
    await removeTagRowTx(tx, ctx, id, input.tag);
    await tx.touch('task', id);
  }
}

/** B-86: the tasks and their rows for `tags`, read in one go before a step writes each (not two queries a task). */
async function readAhead(tx: Tx, ctx: CoreContext, ids: readonly string[], tags: readonly string[]): Promise<void> {
  await readAheadTx(tx, ctx, 'task', ids);
  await readAheadTx(
    tx,
    ctx,
    'task_tag',
    tags.flatMap((tag) => ids.map((id) => taskTagId(ctx, id, tag))),
  );
}
