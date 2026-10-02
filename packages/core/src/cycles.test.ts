import { describe, expect, it } from 'vitest';
import { createContext } from './context';
import { findCycles, repairCycles } from './cycles';
import { queryTasks } from './query';
import { createTestCore } from './testing';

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

  // [TREE-10] runs on two Evolu replicas: tests/sync/convergence.test.ts (ADR 049).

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
