// Domain operations on the Trash ([TREE-16], [TREE-17], ADR 033, ADR 077). Each runs inside the
// caller's transaction, so a command stays one undo step.
import type { CoreContext } from '../context';
import { taskPositionKey } from '../ordering';
import { trashedBranch } from '../tasks';
import type { Tx } from '../tx';

/**
 * [TREE-16] Restores a task and the subtasks deleted with it: back under its parent if the parent
 * is live, otherwise as a top-level task in the Inbox.
 */
export async function restoreTask(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  const [top, ...rest] = await trashedBranch(ctx, input.id);
  const [row] = await ctx.storage.query<{ parent_id: string | null }>({ sql: 'SELECT parent_id FROM task WHERE id = ?', params: [top as string] });
  const parent = row?.parent_id ?? null;
  const parentLive = parent !== null && (await ctx.storage.query({ sql: 'SELECT 1 FROM task WHERE id = ? AND isDeleted IS NOT 1', params: [parent] })).length > 0;
  const back = { isDeleted: 0, deleted_at: null, updated_by: ctx.device };
  await tx.update('task', top as string, parent === null || parentLive
    ? back
    : { ...back, parent_id: null, order_key: await taskPositionKey(tx, ctx, { parent: null, position: 'last', id: top as string }), inbox: 1 });
  for (const t of rest) await tx.update('task', t, back);
}

/** [TREE-17] Deletes a task in the Trash forever, with the subtasks deleted with it. */
export async function purgeTask(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  const purgedAt = ctx.clock.now();
  for (const t of await trashedBranch(ctx, input.id)) await tx.update('task', t, { purged_at: purgedAt, updated_by: ctx.device });
}

/** [TREE-17] "Empty trash": every task in the Trash is deleted forever. */
export async function emptyTrash(tx: Tx, ctx: CoreContext): Promise<void> {
  const purgedAt = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string }>({ sql: 'SELECT id FROM task WHERE isDeleted = 1 AND purged_at IS NULL', params: [] });
  for (const r of rows) await tx.update('task', r.id, { purged_at: purgedAt, updated_by: ctx.device });
}
