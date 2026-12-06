import { afterEach, describe, expect, it } from 'vitest';
import { createAgentRunner } from '../../packages/core/src/agent/runner';
import { AGENT_TOOLS } from '../../packages/core/src/agent/presets';
import { updateTasks } from '../../packages/core/src/operations/tasks';
import { readTask } from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { twoReplicas, type TwoReplicas } from './harness';

// [AGENT-28] ADR 250 decision 9: the agent's undo under sync, on real Evolu replicas through a relay: the agent's own
// write path back (§4 rule 10), through the app's revert.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const tool = (name: string) => AGENT_TOOLS.find((x) => x.name === name)!;

describe('the agent’s undo under sync', () => {
  it('[AGENT-28] [CMD-15] an agent’s step undone keeps what another device changed since, and takes back the rest there too', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = createAgentRunner({ storage: mac.storage, clock: mac.ctx.clock, logger: { warn: () => {} } });
    const token = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };
    const [kept, back] = [await mac.task({ title: 'Plan trip' }), await mac.task({ title: 'Call mum' })];
    await runner.step(token, { tool: tool('update_task') }, async (tx, ctx, schema) => {
      await updateTasks(tx, ctx, schema, { ids: [kept, back], patch: { title: 'Renamed' } });
      return { kind: 'changed', ids: [kept, back], fields: ['title'], titles: ['Renamed', 'Renamed'] };
    });
    await sync.settled();
    await inTx(phone.ctx, async (tx) => {
      await updateTasks(tx, phone.ctx, await phone.schema(), { ids: [kept], patch: { title: 'Plan the trip' } }); // the person's later edit
    });
    await sync.settled();

    expect(await runner.undo(token, { tool: tool('undo') })).toMatchObject({
      kind: 'undone',
      lines: [expect.stringMatching(/: undone, except 1 task that changed since\.$/)],
    });
    await sync.settled();
    for (const device of [mac, phone]) {
      expect((await readTask(device, kept)).title).toBe('Plan the trip');
      expect((await readTask(device, back)).title).toBe('Call mum');
    }
  });
});
