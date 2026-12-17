// Parent cycles created by concurrent moves on two devices ([TREE-08]–[TREE-10], ADR 086).
import { storedName } from './one-line';
import { ordinal } from '@cinnabar/filter';
import type { SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { taskIs } from './lifecycle';
import { blockPositionKeys } from './ordering';
import { plural } from './plural';

import { inTx } from './tx';
import { quotedTitle } from './title-text';

export interface CycleRepair {
  cycle: string[];
  /** The task moved to the top level: the lowest id in the cycle. */
  task: string;
  title: string;
  from: string | null;
  /** ADR 169: in the Trash, so no toast names it. */
  inTrash: boolean;
}

/**
 * [TREE-09] Finds parent cycles among live tasks and those in the Trash (ADR 169) and breaks each deterministically: the task with the lowest id in the
 * cycle moves to the top level, last (its position, `parent_id` with `order_key`; nothing else). The
 * cycles are repaired in the order of those ids, in one transaction, so every replica with the same
 * rows writes the same values ([TREE-10]). Not undoable. Returns the repairs made, in that order.
 */
export async function repairCycles(ctx: CoreContext): Promise<CycleRepair[]> {
  // ADR 169: live tasks and those in the Trash, where two devices' moves and a deletion can make a loop too.
  const rows = await ctx.storage.query<{ id: string; parent_id: string | null; title: SqlValue; trashed: number }>({
    sql: `SELECT id, parent_id, title, (${taskIs('trash')}) AS trashed FROM task WHERE (${taskIs('live')}) OR (${taskIs('trash')}) ORDER BY id`,
    params: [],
  });
  const trashed = new Set(rows.filter((r) => r.trashed === 1).map((r) => r.id));
  const parentOf = new Map(rows.map((r) => [r.id, r.parent_id]));
  const titleOf = new Map(rows.map((r) => [r.id, storedName(r.title)]));
  const repairs = findCycles(parentOf)
    .map((cycle) => {
      const task = [...cycle].sort()[0] as string;
      return {
        cycle,
        task,
        title: titleOf.get(task) as string,
        from: parentOf.get(task) ?? null,
        inTrash: trashed.has(task),
      };
    })
    .sort((a, b) => ordinal(a.task, b.task));
  if (!repairs.length) return repairs;
  await inTx(ctx, async (tx) => {
    const keys = await blockPositionKeys(tx, ctx, { parent: null, position: 'last', ids: repairs.map((r) => r.task) }); // the top level read once, the tasks last in this order
    for (const [i, r] of repairs.entries()) {
      await tx.update('task', r.task, { parent_id: null, order_key: keys[i]! });
      ctx.logger.warn(`Repaired a parent cycle (${r.cycle.join(' → ')}): moved ${r.task} to the top level.`, {
        cycle: r.cycle,
        task: r.task,
      });
    }
  });
  return repairs;
}

/** [TREE-09] The toast for the repairs one pass made (ADR 086). */
export function cycleRepairText(repairs: readonly CycleRepair[]): string {
  const [only] = repairs;
  if (repairs.length === 1 && only)
    return `Moved ${quotedTitle(only.title)} to the top level to fix a conflict between devices.`;
  return `Moved ${plural(repairs.length, 'task', 'tasks')} to the top level to fix conflicts between devices: ${repairs.map((r) => quotedTitle(r.title)).join(', ')}.`;
}

/** Each cycle once, as the ids along it (starting anywhere). */
export function findCycles(parentOf: ReadonlyMap<string, string | null>): string[][] {
  const cycles: string[][] = [];
  const done = new Set<string>();
  for (const start of parentOf.keys()) {
    const path: string[] = [];
    const onPath = new Map<string, number>();
    let node: string | null = start;
    while (node !== null && parentOf.has(node) && !done.has(node) && !onPath.has(node)) {
      onPath.set(node, path.length);
      path.push(node);
      node = parentOf.get(node) ?? null;
    }
    if (node !== null && onPath.has(node)) cycles.push(path.slice(onPath.get(node)));
    for (const n of path) done.add(n);
  }
  return cycles;
}
