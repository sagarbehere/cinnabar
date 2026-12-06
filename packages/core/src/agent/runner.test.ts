// [AGENT-20] The agent's runner: one queue, and the repairs after each change it hears (ADR 250 decisions 11 and 16).
import { describe, expect, it } from 'vitest';
import { maintenance, NO_REPAIRS } from '../maintenance';
import { createTestCore, receivedFromNewer, writtenElsewhere, type TestCore } from '../testing';
import { createAgentRunner } from './runner';

/** A runner over `t`'s storage, its warnings kept. */
function runnerOn(t: TestCore) {
  const warnings: string[] = [];
  const runner = createAgentRunner({
    storage: t.storage,
    clock: t.ctx.clock,
    logger: { warn: (m, data) => void warnings.push(`${m} ${JSON.stringify(data)}`) },
  });
  return { runner, warnings };
}

/** A cycle between two tasks, as sync can bring one ([TREE-09]): what a repair undoes. */
async function cycleArrives(t: TestCore): Promise<void> {
  const a = await t.task({ title: 'a' });
  const b = await t.task({ title: 'b', parentId: a });
  await writtenElsewhere(t, 'task', a, { parent_id: b });
}

describe('[AGENT-20] the repairs after a change heard', () => {
  it('[AGENT-20] [SYNC-03] a change from elsewhere is repaired by the runner, in a job of its own', async () => {
    const t = createTestCore();
    const { runner, warnings } = runnerOn(t);
    runner.start();
    await cycleArrives(t);
    await runner.settled();
    expect(await maintenance(t.ctx)).toEqual(NO_REPAIRS); // nothing left: the runner repaired it
    expect(warnings.filter((w) => w.includes('failed'))).toEqual([]);
  });

  it('[AGENT-20] while the account holds newer data, nothing is repaired', async () => {
    const t = createTestCore();
    const { runner } = runnerOn(t);
    runner.start();
    receivedFromNewer(t, { table: 'task', id: await t.task({ title: 'Plan trip' }), column: 'flavour', value: 'mint' });
    await cycleArrives(t);
    await runner.settled();
    expect((await maintenance(t.ctx)).cycles).toHaveLength(1); // still there for this version's own repair to find
  });

  it('[AGENT-20] a repair that fails is reported by its job’s name, without its message, and the next change is repaired', async () => {
    const t = createTestCore();
    let failing = true;
    const storage = {
      ...t.storage,
      query: (q: Parameters<TestCore['storage']['query']>[0]) =>
        // arch-exception(test-storage): a repair's read made to fail, which only a storage that stands in the way can do
        failing && /parent_id/.test(q.sql)
          ? Promise.reject(new Error('“Plan trip” couldn’t be read'))
          : // arch-exception(test-storage): as above: every other read passes through
            t.storage.query(q),
    } as TestCore['storage'];
    const warnings: string[] = [];
    const runner = createAgentRunner({
      storage,
      clock: t.ctx.clock,
      logger: { warn: (m, data) => void warnings.push(`${m} ${JSON.stringify(data)}`) },
    });
    runner.start();
    await runner.settled();
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join()).not.toContain('Plan trip'); // the agent logs no task text ([SYNC-09])
    expect(warnings[0]).toMatch(/^The agent’s job “Repair the account” failed\. \{"error":"Error"\}$/);
    failing = false;
    await cycleArrives(t);
    await runner.settled();
    expect(await maintenance(t.ctx)).toEqual(NO_REPAIRS);
  });
});
