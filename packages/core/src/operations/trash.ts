// Domain operations on the Trash ([TREE-16], [TREE-17], ADR 033, ADR 077). Each runs inside the
// caller's transaction, so a command stays one undo step.
import { flagColumn } from '../move-flags';
import type { CoreContext } from '../context';
import { purged, revived, taskIs } from '../lifecycle';
import { taskPositionKey } from '../ordering';
import { readAheadTx } from '../chunks';
import { liveTaskOrNull } from '../live-tasks';
import { trashedBranch } from '../trash';
import type { Tx } from '../tx';

/**
 * [TREE-16] Restores a task and the subtasks deleted with it: back under its parent if the parent
 * is live, otherwise as a top-level task in the Inbox. The whole lifecycle set is written (ADR 082).
 */
export async function restoreTask(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  const { ids } = await trashedBranch(ctx, input.id);
  const [top, ...rest] = ids as [string, ...string[]];
  await readAheadTx(tx, ctx, 'task', ids); // B-86: one read for the branch, not one per task
  const [row] = await ctx.storage.query<{ parent_id: string | null }>({
    sql: 'SELECT parent_id FROM task WHERE id = ?',
    params: [top],
  });
  const parent = row?.parent_id ?? null;
  const parentLive = parent !== null && (await liveTaskOrNull(ctx, parent)) !== null;
  const back = revived('task');
  await tx.update(
    'task',
    top,
    parent === null || parentLive
      ? back
      : {
          ...back,
          parent_id: null,
          order_key: await taskPositionKey(tx, ctx, { parent: null, position: 'last', id: top }),
          inbox: flagColumn(true),
        },
  );
  for (const t of rest) await tx.update('task', t, back);
}

/** [TREE-17] Deletes a task in the Trash forever, with the subtasks deleted with it (the whole lifecycle set, ADR 082). */
export async function purgeTask(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  const purgedAt = tx.time(); // the step's one time (R-344)
  const branch = await trashedBranch(ctx, input.id);
  await readAheadTx(tx, ctx, 'task', branch.ids); // B-86
  for (const t of branch.ids) await tx.update('task', t, purged(branch.deletedAt, purgedAt));
}

/** [TREE-17] "Empty trash": every task in the Trash is deleted forever, each keeping its `deleted_at` (ADR 082). */
export async function emptyTrash(tx: Tx, ctx: CoreContext): Promise<void> {
  const purgedAt = tx.time(); // the step's one time (R-344)
  const rows = await ctx.storage.query<{ id: string; deleted_at: string | null }>({
    sql: `SELECT id, deleted_at FROM task WHERE ${taskIs('trash')}`,
    params: [],
  });
  await readAheadTx(
    tx,
    ctx,
    'task',
    rows.map((r) => r.id),
  ); // B-86: one read for the whole Trash
  for (const r of rows) await tx.update('task', r.id, purged(r.deleted_at, purgedAt));
}
