import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentRunner, AgentToken } from '../../packages/core/src/agent/runner';
import { listSteps } from '../../packages/core/src/agent/undo-list';
import { doneCopyId } from '../../packages/core/src/ids';
import { completeTasks, updateTasks } from '../../packages/core/src/operations/tasks';
import {
  committedLocally,
  startedAgentRunner,
  readTask,
  repeatStored,
  storedRows,
  type TestCore,
} from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { twoReplicas, type TwoReplicas } from './harness';

// [AGENT-28] ADR 250 decision 9, build order 6: the agent's undo under sync, on real Evolu replicas through a relay, its
// steps made by core's own write steps: an undo racing the person's edit; a completion undone after the series moved on
// elsewhere; a creation the person changed since; a step an older version kept.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };

/** A step that must go through: the ids it wrote. */
async function stepped(r: ReturnType<AgentRunner['step']>): Promise<string[]> {
  const done = await r;
  if (done.kind !== 'done') throw new Error(`refused: ${JSON.stringify(done)}`);
  return done.changed.tasks;
}

/** The person's edit of a task on the phone, as its editor writes it. */
const onPhone = (phone: TestCore, id: string, patch: Parameters<typeof updateTasks>[3]['patch']) =>
  inTx(phone.ctx, async (tx) => void (await updateTasks(tx, phone.ctx, await phone.schema(), { ids: [id], patch })));

describe('the agent’s undo under sync', () => {
  it('[AGENT-28] [CMD-15] an agent’s step undone keeps what another device changed since, and takes back the rest there too', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = await startedAgentRunner(mac);
    const [kept, back] = [await mac.task({ title: 'Plan trip' }), await mac.task({ title: 'Call mum' })];
    await stepped(
      runner.step(
        hermes,
        { tool: 'update_task' },
        {
          ids: [kept, back],
          title: 'Renamed',
          expected: { [kept]: { title: 'Plan trip' }, [back]: { title: 'Call mum' } },
        },
      ),
    );
    await sync.settled();
    await onPhone(phone, kept, { title: 'Plan the trip' }); // the person's later edit
    await sync.settled();
    expect(await runner.undo(hermes, {})).toMatchObject({
      kind: 'undone',
      lines: [expect.stringMatching(/: undone, except 1 task that changed since\.$/)],
    });
    await sync.settled();
    for (const device of [mac, phone]) {
      expect((await readTask(device, kept)).title).toBe('Plan the trip');
      expect((await readTask(device, back)).title).toBe('Call mum');
    }
  });

  it('[AGENT-28] an undo racing the person’s edit of the same task: both devices end alike, column by column', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = await startedAgentRunner(mac);
    const id = await mac.task({ title: 'Call mum' });
    await stepped(
      runner.step(
        hermes,
        { tool: 'update_task' },
        { ids: [id], title: 'Ring mum', due_date: 'fri', expected: { [id]: { title: 'Call mum', due_date: null } } },
      ),
    );
    await sync.settled();
    await sync.concurrently(async () => {
      await runner.undo(hermes, {});
      await onPhone(phone, id, { title: 'Ring mum tonight' }); // not yet heard by the agent
    });
    const [onMac, there] = [await readTask(mac, id), await readTask(phone, id)];
    expect(there).toMatchObject({ title: onMac.title, due_date: onMac.due_date });
    expect(onMac.title).toBe('Ring mum tonight'); // the later write's: the person's
    expect(onMac.due_date).toBeNull(); // the agent's date taken back
  });

  it('[AGENT-28] [DATA-57] a completion undone after the phone completed the series’ next occurrence: the person’s stays', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = await startedAgentRunner(mac);
    const id = await mac.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(mac, id, 'FREQ=DAILY');
    await stepped(runner.step(hermes, { tool: 'complete_task' }, { tasks: [{ id, occurrence: FIXTURE_TODAY }] }));
    await sync.settled();
    await inTx(phone.ctx, async (tx) => void (await completeTasks(tx, phone.ctx, await phone.schema(), { ids: [id] })));
    await sync.settled();
    const undone = await runner.undo(hermes, {});
    await sync.settled();
    for (const device of [mac, phone]) {
      expect((await readTask(device, id)).do_date).toBe(addDays(FIXTURE_TODAY, 2)); // the phone's completion moved it on
      expect(
        await storedRows(device, 'task', { id: doneCopyId(device.ctx, id, addDays(FIXTURE_TODAY, 1)) }),
      ).toMatchObject([{ status: 'done', isDeleted: 0 }]);
    }
    expect(undone).toEqual({
      kind: 'undone',
      lines: ['Completed “Water plants”: can’t be undone, it changed since.'],
      changed: { tasks: [], views: [] },
    });
    // the series and its done copy go back together or not at all: the series moved on, so the agent's copy stays,
    // today's occurrence still done
    for (const device of [mac, phone])
      expect(await storedRows(device, 'task', { id: doneCopyId(device.ctx, id, FIXTURE_TODAY) })).toMatchObject([
        { isDeleted: 0, status: 'done' },
      ]);
  });

  it('[AGENT-28] a creation the person tagged since is kept whole, and the answer says so', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = await startedAgentRunner(mac);
    const [id] = await stepped(runner.step(hermes, { tool: 'create_task' }, { title: 'Book train' }));
    await sync.settled();
    await onPhone(phone, id!, { tags: { add: ['travel'] } });
    await sync.settled();
    expect(await runner.undo(hermes, {})).toMatchObject({
      kind: 'undone',
      lines: [expect.stringContaining('changed since')],
    });
    await sync.settled();
    for (const device of [mac, phone])
      expect(await readTask(device, id!)).toMatchObject({ title: 'Book train', tags: ['travel'] });
  });

  it('[AGENT-28] [AGENT-25] a step an older version kept is undone as any, on both devices', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const runner = await startedAgentRunner(mac);
    const [id] = await stepped(runner.step(hermes, { tool: 'create_task' }, { title: 'Book train' }));
    const [step] = await listSteps(mac.ctx, hermes.id);
    const [row] = await storedRows(mac, '_agent_step', { id: step!.id });
    const body = { ...JSON.parse(String(row!['body'])), version: '0.9.0' }; // the build before, same form
    await committedLocally(mac, {
      type: 'upsert',
      table: '_agent_step',
      id: step!.id,
      values: { body: JSON.stringify(body) },
    });
    await sync.settled();
    expect(await runner.undo(hermes, {})).toMatchObject({
      kind: 'undone',
      lines: [expect.stringMatching(/undone\.$/)],
    });
    await sync.settled();
    for (const device of [mac, phone])
      expect((await storedRows(device, 'task', { id: id! }))[0]).toMatchObject({ isDeleted: 1 });
  });
});
