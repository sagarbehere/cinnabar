// Deleting a task to the Trash, and what the Trash lists (ADR 033); restoring and deleting forever are operations
// (`operations/trash.ts`).
import { storedName } from './one-line';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { readAheadTx } from './chunks';
import { instantOrNull } from './clock';
import { taskIs, trashed } from './lifecycle';
import { liveTask } from './live-tasks';
import { descendantIds } from './query';
import { walkDown } from './tree';
import type { Tx } from './tx';

/** [TREE-13] Moves a task and its subtree to the Trash, with one `deleted_at` for all of it ([DATA-37]). */
export async function deleteTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  await deleteBranchTx(tx, ctx, id);
}

/**
 * `deleteTaskTx`, returning the branch it moved, at the step's one time (`Tx.time()`): every branch of one step has the same
 * `deleted_at`, so branches that overlap (a task below a loop sync made, selected with a task in it) write the same value
 * (R-317, R-344).
 */
export async function deleteBranchTx(tx: Tx, ctx: CoreContext, id: string): Promise<string[]> {
  const deletedAt = tx.time();
  await liveTask(ctx, id);
  const branch = [id, ...(await descendantIds(ctx, id))];
  await readAheadTx(tx, ctx, 'task', branch); // B-86: one read for the branch, not one per task
  for (const t of branch) await tx.update('task', t, trashed(deletedAt));
  return branch;
}

/**
 * A task in the Trash and the subtasks deleted with it (the same `deleted_at`, [TREE-16]), top
 * first, with that `deleted_at`. Subtasks deleted earlier on their own aren't part of it.
 */
export async function trashedBranch(
  ctx: CoreContext,
  id: string,
): Promise<{ ids: string[]; deletedAt: string | null }> {
  const rows = await ctx.storage.query<{ id: string; deleted_at: string | null }>({
    sql: `WITH RECURSIVE ${walkDown('branch', `SELECT id AS root, id FROM task WHERE id = ? AND ${taskIs('trash')}`, `${taskIs('trash', 'c')} AND c.deleted_at IS w.d`)}
          SELECT t.id, t.deleted_at FROM branch b JOIN task t ON t.id = b.id ORDER BY b.id <> b.root`,
    params: [id],
  });
  if (!rows.length) throw new CoreError('That task isn’t in the Trash.');
  return { ids: rows.map((r) => r.id), deletedAt: rows[0]?.deleted_at ?? null };
}

/** [UI-63] One row of the Trash: a deleted branch. */
export interface TrashItem {
  id: string;
  title: string;
  /** When it went to the Trash ([DATA-37]: every task in the Trash has a time, ADR 090); null for a row synced without one, until the lifecycle repair gives it one (`lifecycle.ts`). */
  deletedAt: string | null;
  /** Subtasks deleted with it. */
  subtasks: number;
}

/**
 * [UI-63] What the Trash lists: each deleted branch once, newest first. A task
 * is a row of its own unless its parent is in the Trash from the same deletion.
 */
export async function listTrash(ctx: CoreContext): Promise<TrashItem[]> {
  const rows = await ctx.storage.query<Row & { id: string; subtasks: number }>({
    // Each branch's top: in the Trash, and not under a task deleted at the same time.
    sql: `WITH RECURSIVE ${walkDown(
      'branch',
      `SELECT t.id AS root, t.id FROM task t LEFT JOIN task p ON p.id = t.parent_id
              WHERE ${taskIs('trash', 't')} AND NOT (p.id IS NOT NULL AND ${taskIs('trash', 'p')} AND p.deleted_at IS t.deleted_at)`,
      `${taskIs('trash', 'c')} AND c.deleted_at IS w.d`,
    )}
          , sizes AS (SELECT root, count(*) - 1 AS subtasks FROM branch GROUP BY root)
          SELECT t.id, t.title, t.deleted_at, sizes.subtasks
          FROM task t JOIN sizes ON sizes.root = t.id
          ORDER BY t.deleted_at DESC, t.title, t.id`,
    params: [],
  });
  return rows.map((r) => ({
    id: r.id,
    title: storedName(r.title),
    deletedAt: instantOrNull(r.deleted_at),
    subtasks: Number(r.subtasks),
  }));
}
