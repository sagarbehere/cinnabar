// [TREE-18] A live task under a deleted parent: added or moved there on another device after the
// parent was deleted there (Q32, ADR 087 decision 3).
import { storedName } from '../one-line';
import type { SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from '../context';
import { taskIs, trashed } from '../lifecycle';
import { plural } from '../plural';
import { readAheadTx } from '../chunks';
import { descendantIds } from '../query';
import { inTx } from '../tx';
import { quotedTitle } from '../title-text';

export interface OrphanRepair {
  /** The live task whose parent is deleted: moved to the Trash, with its live subtasks. */
  task: string;
  title: string;
  parentTitle: string;
  /** Its live subtasks, moved with it. */
  subtasks: string[];
}

/**
 * [TREE-18] Each live task whose parent row exists and is in the Trash or gone for good goes to the
 * Trash with the parent's `deleted_at` (the lifecycle repair, earlier in the pass, gives a parent in the
 * Trash one; a parent gone for good without one: the repair's time, ADR 090), never `purged_at`, and its live subtasks with
 * it, so the Trash and Restore treat it as part of the parent's branch. A parent row that hasn't
 * arrived yet is no reason: such a task is left alone. In id order, one transaction; not undoable.
 */
export async function repairOrphans(ctx: CoreContext): Promise<OrphanRepair[]> {
  const orphans = await ctx.storage.query<{
    id: string;
    title: SqlValue;
    parent_title: SqlValue;
    deleted_at: string | null;
  }>({
    sql: `SELECT c.id, c.title, p.title AS parent_title, p.deleted_at FROM task c JOIN task p ON p.id = c.parent_id
          WHERE ${taskIs('live', 'c')} AND NOT (${taskIs('live', 'p')}) ORDER BY c.id`,
    params: [],
  });
  if (!orphans.length) return [];
  const at = ctx.clock.now();
  const repairs: OrphanRepair[] = [];
  await inTx(ctx, async (tx) => {
    for (const o of orphans) {
      const subtasks = (await descendantIds(ctx, o.id)).sort(); // in id order
      await readAheadTx(tx, ctx, 'task', [o.id, ...subtasks]); // B-86
      for (const id of [o.id, ...subtasks]) await tx.update('task', id, trashed(o.deleted_at ?? at));
      repairs.push({ task: o.id, title: storedName(o.title), parentTitle: storedName(o.parent_title), subtasks });
      ctx.logger.warn(
        `Moved ${o.id} to the Trash with its deleted parent (${plural(subtasks.length, 'subtask', 'subtasks')} with it).`,
        o,
      );
    }
  });
  return repairs;
}

/** [TREE-18] The toast for the tasks a pass moved to the Trash with their deleted parents (ADR 087). */
export function orphanRepairText(repairs: readonly OrphanRepair[]): string {
  const [only] = repairs;
  if (repairs.length === 1 && only)
    return `${quotedTitle(only.title)} was added to ${quotedTitle(only.parentTitle)} on another device after it was deleted. It’s in the Trash with it.`;
  return `${plural(repairs.length, 'task was', 'tasks were')} added on another device to tasks that had been deleted. They’re in the Trash with them.`;
}
