import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { builtinViewId, doneCopyId } from '../../packages/core/src/ids';
import { createAgentRunner, type AgentRunner, type AgentToken } from '../../packages/core/src/agent/runner';
import { updateTasks } from '../../packages/core/src/operations/tasks';
import { restoreTask } from '../../packages/core/src/operations/trash';
import { getView, seedNewAccount } from '../../packages/core/src/views';
import { updateView } from '../../packages/core/src/operations/views';
import { updateProperty } from '../../packages/core/src/operations/properties';
import { propertyByKey } from '../../packages/core/src/query';
import { asChanged } from '../../packages/core/src/changed';
import {
  addMockProperties,
  homeZoneSet,
  readTask,
  repeatStored,
  storedRows,
  type TestCore,
} from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { TOOL_DEFINITIONS } from '../../apps/agent/src/tools';
import { twoReplicas, type TwoReplicas } from './harness';

// §4 rule 10, ADR 250 build order 6: every write path the agent serves, on real Evolu replicas through a relay: the agent's
// step on its replica (the Mac's here) while the phone edits the same rows, both converging, the agent's rows signed with
// its token's name and its own rows (undo list, counts, answers) on its replica alone. A row per served write tool: the
// list grows with the tools, checked against the served definitions.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'organiser', ceiling: 100 };

/** The agent's runner, core's own steps, on `device`'s replica, its account given a home time zone. */
async function agentOn(device: TestCore): Promise<AgentRunner> {
  await homeZoneSet(device, 'Europe/Berlin');
  const runner = createAgentRunner({ storage: device.storage, clock: device.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  return runner;
}

/** The phone renaming `id`, as the person would. */
const renamedOnPhone = (phone: TestCore, id: string, title: string) =>
  inTx(
    phone.ctx,
    async (tx) => void (await updateTasks(tx, phone.ctx, await phone.schema(), { ids: [id], patch: { title } })),
  );

/** A daily series on `device`, its occurrence today. */
async function series(device: TestCore): Promise<string> {
  const id = await device.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
  await repeatStored(device, id, 'FREQ=DAILY');
  return id;
}

/** A step that must go through. */
async function done(step: ReturnType<AgentRunner['step']>): Promise<void> {
  const r = await step;
  if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
}

/** A view the agent made, its id. */
async function madeView(agent: AgentRunner): Promise<string> {
  const r = await agent.step(hermes, { tool: 'create_view' }, { name: 'Errands', filter: '#errands' });
  if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.changed.views[0]!;
}

/** The phone's edit of a view's icon, as its icon picker writes it. */
const writtenOnPhone = (phone: TestCore, id: string, view: { icon: string }) =>
  inTx(phone.ctx, async (tx) => updateView(tx, phone.ctx, await phone.schema(), { id, view: asChanged(view) }));

/** Each write tool's row: the agent's call while the phone edits the same rows, then what both devices must hold. */
const ROWS: Readonly<Record<string, (s: TwoReplicas, agent: AgentRunner) => Promise<void>>> = {
  create_task: async ({ mac, phone, ...s }, agent) => {
    const parent = await mac.task({ title: 'Trip' });
    await s.settled();
    let made = '';
    await s.concurrently(async () => {
      const r = await agent.step(
        hermes,
        { tool: 'create_task' },
        { title: 'Book train', parent_id: parent, due_date: 'fri 9am' },
      );
      if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
      made = r.changed.tasks[0]!;
      await renamedOnPhone(phone, parent, 'The trip'); // the person's edit of the parent meanwhile
    });
    for (const device of [mac, phone]) {
      expect(await readTask(device, made)).toMatchObject({
        title: 'Book train',
        parent_id: parent,
        due_time: '09:00',
        created_by: 'agent:Hermes',
      });
      expect((await readTask(device, parent)).title).toBe('The trip');
    }
  },
  update_task: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call the bank', tags: ['home'] });
    await s.settled();
    await s.concurrently(async () => {
      const r = await agent.step(
        hermes,
        { tool: 'update_task' },
        { ids: [id], due_date: 'fri 9am', tags: { add: ['money'] }, expected: { [id]: { due_date: null } } },
      );
      if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
      await inTx(phone.ctx, async (tx) => {
        const patch = { title: 'Call the bank about the loan', tags: { add: ['urgent'] } };
        await updateTasks(tx, phone.ctx, await phone.schema(), { ids: [id], patch });
      }); // the person's rename and tag meanwhile
    });
    for (const device of [mac, phone]) {
      const task = await readTask(device, id);
      expect(task).toMatchObject({ title: 'Call the bank about the loan', due_date: '2026-10-02', due_time: '09:00' });
      expect([...task.tags].sort()).toEqual(['home', 'money', 'urgent']); // each device's addition kept ([AGENT-16])
    }
  },
  complete_task: async ({ mac, phone, ...s }, agent) => {
    const id = await series(mac);
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'complete_task' }, { tasks: [{ id, occurrence: FIXTURE_TODAY }] }));
      await renamedOnPhone(phone, id, 'Water the plants');
    });
    for (const device of [mac, phone]) {
      expect(await readTask(device, id)).toMatchObject({
        title: 'Water the plants',
        do_date: addDays(FIXTURE_TODAY, 1),
        status: 'open',
      });
      expect(await storedRows(device, 'task', { id: doneCopyId(device.ctx, id, FIXTURE_TODAY) })).toHaveLength(1);
    }
  },
  reopen_task: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call mum' });
    await done(agent.step(hermes, { tool: 'complete_task' }, { tasks: [{ id }] }));
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'reopen_task' }, { ids: [id] }));
      await renamedOnPhone(phone, id, 'Call mum back');
    });
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Call mum back', status: 'open' });
  },
  skip_occurrence: async ({ mac, phone, ...s }, agent) => {
    const id = await series(mac);
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'skip_occurrence' }, { tasks: [{ id, occurrence: FIXTURE_TODAY }] }));
      await renamedOnPhone(phone, id, 'Water the plants');
    });
    for (const device of [mac, phone]) {
      expect(await readTask(device, id)).toMatchObject({
        title: 'Water the plants',
        do_date: addDays(FIXTURE_TODAY, 1),
      });
      expect(await storedRows(device, 'task', { id: doneCopyId(device.ctx, id, FIXTURE_TODAY) })).toEqual([]);
    }
  },
  move_task: async ({ mac, phone, ...s }, agent) => {
    const parent = await mac.task({ title: 'Trip' });
    const id = await mac.task({ title: 'Pack' });
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'move_task' }, { ids: [id], parent_id: parent }));
      await renamedOnPhone(phone, id, 'Pack the bags');
    });
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Pack the bags', parent_id: parent });
  },
  move_to_view: async ({ mac, phone, ...s }, agent) => {
    await seedNewAccount(mac.ctx); // the built-in views, as the device that made the account has them
    const id = await mac.task({ title: 'Call mum' });
    await s.settled();
    await s.concurrently(async () => {
      const view_id = builtinViewId(mac.ctx, 'today');
      await done(agent.step(hermes, { tool: 'move_to_view' }, { ids: [id], view_id }));
      await renamedOnPhone(phone, id, 'Call mum back');
    });
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Call mum back', do_date: FIXTURE_TODAY });
  },
  delete_task: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call mum' });
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'delete_task' }, { ids: [id] }));
      await renamedOnPhone(phone, id, 'Call mum back');
    });
    for (const device of [mac, phone])
      expect((await storedRows(device, 'task', { id }))[0]).toMatchObject({ isDeleted: 1, title: 'Call mum back' });
  },
  restore_task: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call mum' });
    await done(agent.step(hermes, { tool: 'delete_task' }, { ids: [id] }));
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'restore_task' }, { id }));
      await inTx(phone.ctx, (tx) => restoreTask(tx, phone.ctx, { id })); // the person restores it too, meanwhile
    });
    for (const device of [mac, phone])
      expect((await storedRows(device, 'task', { id }))[0]).toMatchObject({ isDeleted: 0, title: 'Call mum' });
  },
  create_view: async ({ mac, phone, ...s }, agent) => {
    let id = '';
    await s.concurrently(async () => {
      const r = await agent.step(hermes, { tool: 'create_view' }, { name: 'Errands', filter: '#errands' });
      if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
      id = r.changed.views[0]!;
      await phone.task({ title: 'Buy stamps', tags: ['errands'] }); // the person's own work meanwhile
    });
    for (const device of [mac, phone])
      expect(await getView(device.ctx, id)).toMatchObject({ name: 'Errands', pinned: false });
  },
  update_view: async ({ mac, phone, ...s }, agent) => {
    const id = await madeView(agent);
    await s.settled();
    await s.concurrently(async () => {
      await done(
        agent.step(hermes, { tool: 'update_view' }, { id, name: 'Out and about', expected: { name: 'Errands' } }),
      );
      await writtenOnPhone(phone, id, { icon: 'star' });
    });
    for (const device of [mac, phone])
      expect(await getView(device.ctx, id)).toMatchObject({ name: 'Out and about', icon: 'star' });
  },
  delete_view: async ({ mac, phone, ...s }, agent) => {
    const id = await madeView(agent);
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'delete_view' }, { id }));
      await writtenOnPhone(phone, id, { icon: 'star' });
    });
    for (const device of [mac, phone])
      expect((await storedRows(device, 'view', { id }))[0]).toMatchObject({ isDeleted: 1, icon: 'star' });
  },
  rename_tag: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call the bank', tags: ['wrk'] });
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'rename_tag' }, { from: 'wrk', to: 'work' }));
      await renamedOnPhone(phone, id, 'Call the bank today');
    });
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Call the bank today', tags: ['work'] });
  },
  delete_tag: async ({ mac, phone, ...s }, agent) => {
    const id = await mac.task({ title: 'Call the bank', tags: ['home', 'money'] });
    await s.settled();
    await s.concurrently(async () => {
      await done(agent.step(hermes, { tool: 'delete_tag' }, { tag: 'home', confirm: true }));
      await renamedOnPhone(phone, id, 'Call the bank today');
    });
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Call the bank today', tags: ['money'] });
  },
  update_property: async ({ mac, phone, ...s }, agent) => {
    await addMockProperties(mac);
    await s.settled();
    const p = propertyByKey(await mac.schema(), 'priority', { flagged: false });
    await s.concurrently(async () => {
      await done(
        agent.step(
          hermes,
          { tool: 'update_property' },
          { id: p.id, relabel: [{ id: p.options[0]!.id, label: 'Urgent' }] },
        ),
      );
      await inTx(phone.ctx, async (tx) => {
        const schema = await phone.schema();
        const on = propertyByKey(schema, 'priority', { flagged: false });
        await updateProperty(tx, phone.ctx, schema, { id: on.id, edit: { name: 'Importance' } });
      }); // the person renames the property meanwhile
    });
    for (const device of [mac, phone]) {
      const q = propertyByKey(await device.schema(), 'priority', { flagged: false });
      expect(q).toMatchObject({ name: 'Importance' });
      expect(q.options[0]!.label).toBe('Urgent');
    }
  },
  undo: async ({ mac, phone, ...s }, agent) => {
    const made = async (title: string) => {
      const r = await agent.step(hermes, { tool: 'create_task' }, { title });
      if (r.kind !== 'done') throw new Error('refused');
      return r.changed.tasks[0]!;
    };
    // the person's edit heard first: a creation changed since is kept whole ([AGENT-28], ADR 250 decision 9)
    const kept = await made('Draft');
    await s.settled();
    await renamedOnPhone(phone, kept, 'Draft, filled in');
    await s.settled();
    await agent.undo(hermes, {});
    // the edit not yet heard: the undo takes the creation back as far as the agent has heard, and both converge on that
    const raced = await made('Note');
    await s.settled();
    await s.concurrently(async () => {
      await renamedOnPhone(phone, raced, 'Note, renamed');
      await agent.undo(hermes, {});
    });
    for (const device of [mac, phone]) {
      expect(await readTask(device, kept)).toMatchObject({ title: 'Draft, filled in' });
      const [row] = await storedRows(device, 'task', { id: raced });
      expect(row).toMatchObject({ isDeleted: 1, title: 'Note, renamed' }); // each column the later write's (§4)
    }
  },
};

describe('the agent’s write paths under sync', () => {
  it('[AGENT-27] every served write tool has a row here', () => {
    const served = TOOL_DEFINITIONS.filter((d) => d.tool.step || d.tool.name === 'undo').map((d) => d.tool.name);
    expect(Object.keys(ROWS).sort()).toEqual([...served].sort());
  });

  for (const [tool, row] of Object.entries(ROWS))
    it(`[AGENT-27] [AGENT-06] ${tool}: the agent’s step and the phone’s edit both kept, signed by the token, its own rows on its replica`, async () => {
      sync = await twoReplicas();
      const agent = await agentOn(sync.mac);
      await sync.settled();
      await row(sync, agent);
      expect(await storedRows(sync.phone, '_agent_step')).toEqual([]);
      expect(await storedRows(sync.phone, '_agent_done')).toEqual([]);
    });
});
