import { describe, expect, it } from 'vitest';
import { createContext } from './context';
import { findCycles, repairCycles } from './cycles';
import { queryTasks } from './query';
import { inTx, moveTaskTx } from './tasks';
import { createTestCore, testClock } from './testing';

const parentsOf = async (storage: { query: (q: { sql: string; params: unknown[] }) => Promise<Record<string, unknown>[]> }) =>
  Object.fromEntries((await storage.query({ sql: 'SELECT id, parent_id FROM task ORDER BY id', params: [] })).map((r) => [r.id, r.parent_id]));

describe('cycle repair', () => {
  it('finds each cycle once', () => {
    const parentOf = new Map<string, string | null>([['a', 'b'], ['b', 'c'], ['c', 'a'], ['d', 'a'], ['e', null], ['f', 'f']]);
    expect(findCycles(parentOf).map((c) => [...c].sort())).toEqual([['a', 'b', 'c'], ['f']]);
  });

  it('[TREE-09] moves the lowest-id task in a cycle to its last non-cyclic parent, or to top level, and warns', async () => {
    const t = createTestCore();
    const home = await t.task({ title: 'home' });
    const a = await t.task({ title: 'a', parentId: home });
    const b = await t.task({ title: 'b' });
    // Simulate a cycle arriving by sync: a → b → a.
    await t.storage.mutate([
      { type: 'update', table: 'task', id: a, values: { parent_id: b } },
      { type: 'update', table: 'task', id: b, values: { parent_id: a } },
    ]);
    const repairs = await repairCycles(t.ctx);
    const lowest = [a, b].sort()[0]!;
    expect(repairs).toHaveLength(1);
    expect(repairs[0]!.task).toBe(lowest);
    // a's earlier parent was "home"; b never had an earlier parent, so it goes to top level.
    expect(repairs[0]!.to).toBe(lowest === a ? home : null);
    expect(t.warnings[0]).toMatch(/Repaired a parent cycle/);
    const rows = await queryTasks(t.ctx, await t.schema());
    expect(rows.every((r) => r.depth !== null)).toBe(true);
    expect(await repairCycles(t.ctx)).toEqual([]);
  });

  it('[TREE-10] two replicas that concurrently reparent into a cycle converge to the same acyclic tree', async () => {
    const clock = testClock();
    const mac = createTestCore({ device: 'mac-studio', nodeId: 'mac', clock });
    const phone = createTestCore({ device: 'iphone', nodeId: 'phone', clock });
    const x = await mac.task({ title: 'X' });
    const y = await mac.task({ title: 'Y' });
    const z = await mac.task({ title: 'Z', parentId: x });
    await phone.storage.importChanges(mac.storage.exportChanges());

    // Offline, each device makes a legal move; together they form X → Y → X.
    await inTx(mac.ctx, (tx) => moveTaskTx(tx, mac.ctx, x, y));
    await inTx(phone.ctx, (tx) => moveTaskTx(tx, phone.ctx, y, x));

    // Sync both ways; both replicas now hold the same cyclic state.
    await phone.storage.importChanges(mac.storage.exportChanges());
    await mac.storage.importChanges(phone.storage.exportChanges());
    expect(await parentsOf(mac.storage)).toEqual(await parentsOf(phone.storage));
    expect((await queryTasks(mac.ctx, await mac.schema(), { ids: [x] }))[0]!.depth).toBeNull();

    // Each repairs independently, then they sync again.
    const macRepair = await repairCycles(mac.ctx);
    const phoneRepair = await repairCycles(phone.ctx);
    expect(macRepair.map((r) => [r.task, r.to])).toEqual(phoneRepair.map((r) => [r.task, r.to]));
    await phone.storage.importChanges(mac.storage.exportChanges());
    await mac.storage.importChanges(phone.storage.exportChanges());

    const tree = await parentsOf(mac.storage);
    expect(await parentsOf(phone.storage)).toEqual(tree);
    expect(findCycles(new Map(Object.entries(tree) as [string, string | null][]))).toEqual([]);
    expect(tree[z]).toBe(x); // untouched subtree stays put
    expect((await queryTasks(mac.ctx, await mac.schema())).every((r) => r.depth !== null)).toBe(true);
  });

  it('works without column history (adapters that keep none) by moving to top level', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]);
    const { columnHistory: _unused, ...withoutHistory } = t.storage;
    const noHistory = createContext({ storage: withoutHistory, device: 'x', logger: { warn: () => {} } });
    const [repair] = await repairCycles(noHistory);
    expect(repair!.to).toBeNull();
  });
});
