// Parent cycles created by concurrent moves on two devices ([TREE-08]–[TREE-10]).
import type { CoreContext } from './context';
import { taskIs } from './lifecycle';

export interface CycleRepair {
  cycle: string[];
  task: string;
  from: string | null;
  to: string | null;
}

/**
 * Finds parent cycles and breaks each deterministically: the task with the lowest id in the cycle
 * is moved to its most recent earlier parent that doesn't recreate a cycle, or to top level
 * ([TREE-09]). Every replica with the same data and history makes the same repair, so they
 * converge ([TREE-10]). Returns the repairs made.
 */
export async function repairCycles(ctx: CoreContext): Promise<CycleRepair[]> {
  const rows = (await ctx.storage.query({ sql: `SELECT id, parent_id FROM task WHERE ${taskIs('live')}`, params: [] })) as {
    id: string;
    parent_id: string | null;
  }[];
  const parentOf = new Map(rows.map((r) => [r.id, r.parent_id]));
  const repairs: CycleRepair[] = [];

  for (const cycle of findCycles(parentOf)) {
    const task = [...cycle].sort()[0] as string;
    const from = parentOf.get(task) ?? null;
    const to = await lastSafeParent(ctx, task, from, parentOf);
    parentOf.set(task, to);
    repairs.push({ cycle, task, from, to });
    ctx.logger.warn(`Repaired a parent cycle (${cycle.join(' → ')}): moved ${task} to ${to ?? 'top level'}.`, { cycle, task, to });
  }
  if (repairs.length) {
    // A system repair: not an undoable user action, and attributed to this device.
    await ctx.storage.mutate(
      repairs.map((r) => ({ type: 'update' as const, table: 'task' as const, id: r.task, values: { parent_id: r.to, updated_by: ctx.device } })),
    );
  }
  return repairs;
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

function wouldCycle(task: string, parent: string, parentOf: ReadonlyMap<string, string | null>): boolean {
  const seen = new Set<string>();
  for (let p: string | null = parent; p !== null && parentOf.has(p); p = parentOf.get(p) ?? null) {
    if (p === task || seen.has(p)) return true;
    seen.add(p);
  }
  return false;
}

async function lastSafeParent(
  ctx: CoreContext, task: string, current: string | null, parentOf: ReadonlyMap<string, string | null>,
): Promise<string | null> {
  const history = (await ctx.storage.columnHistory?.('task', task, 'parent_id')) ?? [];
  for (const change of history) {
    const candidate = change.value as string | null;
    if (candidate === current) continue;
    if (candidate === null) return null;
    if (parentOf.has(candidate) && !wouldCycle(task, candidate, parentOf)) return candidate;
  }
  return null;
}
