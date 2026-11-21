import { describe, expect, it } from 'vitest';
import { compareOrder } from './ordering';
import { cycleRepairText, findCycles, repairCycles, type CycleRepair } from './cycles';
import { queryTasks } from './query';
import { createTestCore, storedRows, type TestCore, writtenElsewhere } from './testing';

/** Parents written as one synced change would bring them, bypassing core's own checks. */
const syncedParents = (t: TestCore, parents: Record<string, string | null>) =>
  writtenElsewhere(
    t,
    Object.entries(parents).map(([id, parent_id]) => ({ table: 'task' as const, id, values: { parent_id } })),
  );

/** The top-level tasks' ids, in stored order (the position is a rule about rows, so `storedRows`). */
const topLevel = async (t: TestCore) =>
  (await storedRows(t, 'task'))
    .filter((r) => r.parent_id === null)
    .map((r) => ({ id: r.id as string, order_key: r.order_key as string }))
    .sort(compareOrder)
    .map((r) => r.id);

describe('cycle repair (ADR 086)', () => {
  it('finds each cycle once', () => {
    const parentOf = new Map<string, string | null>([
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'a'],
      ['d', 'a'],
      ['e', null],
      ['f', 'f'],
    ]);
    expect(findCycles(parentOf).map((c) => [...c].sort())).toEqual([['a', 'b', 'c'], ['f']]);
  });

  it('[TREE-09] moves the lowest-id task in a cycle to the top level, last, changes nothing else about it, and warns', async () => {
    const t = createTestCore();
    const home = await t.task({ title: 'Home' });
    const a = await t.task({ title: 'Paint', parentId: home, do_date: '2026-10-14', tags: ['diy'] });
    const b = await t.task({ title: 'Buy paint', inbox: true });
    await t.task({ title: 'Later' });
    await syncedParents(t, { [a]: b, [b]: a }); // each device's legal move, together a loop
    const lowest = [a, b].sort()[0] as string;
    const stored = async () => (await storedRows(t, 'task', { id: lowest }))[0] as Record<string, unknown>;
    const before = await stored();

    const repairs = await repairCycles(t.ctx);

    expect(repairs.map((r) => [r.task, r.title])).toEqual([[lowest, before.title]]);
    expect((await topLevel(t)).at(-1)).toBe(lowest);
    const after = await stored();
    expect(after.parent_id).toBeNull();
    // It writes its position, signed by the device that repairs (the loop arrived signed by another), and nothing else (the storage's own stamps aside).
    const changed = Object.keys(after).filter((k) => after[k] !== before[k] && !t.storage.columns.managed.includes(k));
    expect(changed.sort()).toEqual(['order_key', 'parent_id', 'updated_by']);
    expect(after.updated_by).toBe(t.ctx.device);
    expect(t.warnings[0]).toMatch(/Repaired a parent cycle/);
    expect((await queryTasks(t.ctx, await t.schema())).every((r) => r.depth !== null)).toBe(true);
    expect(await repairCycles(t.ctx)).toEqual([]);
  });

  it('[TREE-09] repairs two cycles in one pass in the order of the ids it moves, each with its own place at the end', async () => {
    const t = createTestCore();
    const ids = await Promise.all(['a', 'b', 'c', 'd'].map((title) => t.task({ title })));
    const [a, b, c, d] = ids as [string, string, string, string];
    await syncedParents(t, { [a]: b, [b]: a, [c]: d, [d]: c });
    const moved = [[a, b].sort()[0], [c, d].sort()[0]].sort() as string[];

    const repairs = await repairCycles(t.ctx);

    expect(repairs.map((r) => r.task)).toEqual(moved);
    expect((await topLevel(t)).slice(-2)).toEqual(moved);
    const keys = (await storedRows(t, 'task')).filter((r) => moved.includes(r.id as string)).map((r) => r.order_key);
    expect(new Set(keys).size).toBe(2);
  });

  it('[TREE-09] the toast names the task, or every task one pass moved', () => {
    const repair = (title: string): CycleRepair => ({ cycle: [], task: title, title, from: null, inTrash: false });
    expect(cycleRepairText([repair('Plan trip')])).toBe(
      'Moved “Plan trip” to the top level to fix a conflict between devices.',
    );
    expect(cycleRepairText([repair('Plan trip'), repair('Pack')])).toBe(
      'Moved 2 tasks to the top level to fix conflicts between devices: “Plan trip”, “Pack”.',
    );
  });

  // [TREE-10] runs on two Evolu replicas: tests/sync/convergence.test.ts (ADR 049).
});
