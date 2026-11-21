import { createAppOwner, createOwnerSecret, createRandomBytes } from '@evolu/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { findCycles, repairCycles } from '../../packages/core/src/cycles';
import { maintenance } from '../../packages/core/src/maintenance';
import { queryTasks } from '../../packages/core/src/query';
import { deleteTasks, moveTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { listTrash } from '../../packages/core/src/trash';
import { inTx } from '../../packages/core/src/tx';
import { readTask, runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [SYNC-06] Two devices on real Evolu replicas, through a relay (ADR 049).

/** Ten times what an unheld change takes to reach the other replica here: if it isn't held, it has arrived. */
const UNHELD_MS = 200;
/** A socket of the test's own names an owner, as every connection must ([SYNC-15]); which one doesn't matter. */
const ANY_OWNER = createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** Every task's stored parent, deleted ones included: what the replicas must agree on (§4). */
const parentsOf = async (t: TestCore) =>
  Object.fromEntries((await storedRows(t, 'task')).map((r) => [r.id, r.parent_id]));
/** Every task's stored place, parent and key. */
const placesOf = async (t: TestCore) =>
  Object.fromEntries((await storedRows(t, 'task')).map((r) => [r.id, [r.parent_id, r.order_key]]));

describe('two replicas (the sync harness)', () => {
  it('[SYNC-06] a task made on one device appears on the other', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const id = await mac.task({ title: 'Buy milk' });
    await sync.settled();
    expect((await readTask(phone, id)).title).toBe('Buy milk');
  });

  it('[SYNC-15] the relay answers 400 to a connection that names no owner, and the test fails', async () => {
    sync = await twoReplicas();
    const client = new WebSocket(sync.relay.url);
    // With this listener, ws leaves the refused request to us to end (no terminate(): it never opened).
    const status = await new Promise<number | undefined>((resolve) =>
      client.once('unexpected-response', (req, res) => (req.destroy(), resolve(res.statusCode))),
    );
    expect(status).toBe(400);
    await expect(sync.settled()).rejects.toThrow(
      /The relay reported: relay: a connection refused with 400 .*invalid or missing ownerId in URL/,
    ); // the relay's own reason with it (B-84)
  });

  it('a frame the relay can’t handle fails settled(), not a later test (ADR 097)', async () => {
    sync = await twoReplicas();
    const client = new WebSocket(`${sync.relay.url}?ownerId=${ANY_OWNER}`);
    try {
      await new Promise((resolve) => client.once('open', resolve));
      client.send(new Uint8Array([1, 2, 3]), { binary: true });
      await vi.waitFor(() => expect(sync.relay.hasErrors()).toBe(true)); // the frame read first: else settled() could see the relay quiet before the frame arrived
      await expect(sync.settled()).rejects.toThrow(/The relay reported: relay: invalid protocol request/);
    } finally {
      client.close();
    }
  });

  it('a relay error after the last settled() fails the test at teardown (ADR 097, review F1)', async () => {
    sync = await twoReplicas();
    const client = new WebSocket(`${sync.relay.url}?ownerId=${ANY_OWNER}`);
    try {
      await new Promise((resolve) => client.once('open', resolve));
      client.send(new Uint8Array([1, 2, 3]), { binary: true });
      // until the relay has reported it: quiet alone passes at once under load, before the relay has even read it
      await vi.waitFor(() => expect(sync.relay.hasErrors()).toBe(true));
    } finally {
      client.close();
    }
    await expect(sync.close()).rejects.toThrow(/The relay reported: relay: invalid protocol request/);
  });

  it('[SYNC-06] while the relay holds, each device has only its own edit: the replicas are separate devices', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    sync.relay.hold();
    await runOp(mac, updateTask, { id, patch: { title: 'Plan the trip' } });
    await runOp(phone, updateTask, { id, patch: { notes: 'from the phone' } });
    await new Promise((resolve) => setTimeout(resolve, UNHELD_MS));
    expect(await readTask(mac, id)).toMatchObject({ title: 'Plan the trip', notes: null });
    expect(await readTask(phone, id)).toMatchObject({ title: 'Plan trip', notes: 'from the phone' });
    sync.relay.release();
    await sync.settled();
    expect(await readTask(phone, id)).toMatchObject({ title: 'Plan the trip', notes: 'from the phone' });
  });

  it('[SYNC-06] a device taken offline keeps its change, and the other gets it only once it is online again (ADR 156)', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    sync.offline('mac-studio');
    const id = await mac.task({ title: 'Written offline' });
    await new Promise((resolve) => setTimeout(resolve, UNHELD_MS)); // time enough to arrive, were it online
    expect((await storedRows(phone, 'task')).map((r) => r.id)).not.toContain(id);
    sync.online('mac-studio');
    await sync.settled();
    expect((await storedRows(phone, 'task')).map((r) => r.id)).toContain(id);
  });

  it('[SYNC-06] concurrent edits of different fields both survive; of the same field, both devices agree', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTask, { id, patch: { title: 'Plan the trip', notes: 'from the Mac' } });
      await runOp(phone, updateTask, { id, patch: { do_date: '2026-10-05', notes: 'from the phone' } });
    });
    const onMac = await readTask(mac, id);
    expect(onMac).toMatchObject({ title: 'Plan the trip', do_date: '2026-10-05' });
    expect(['from the Mac', 'from the phone']).toContain(onMac.notes);
    expect(await readTask(phone, id)).toEqual(onMac);
  });

  it('[TREE-10] two replicas that concurrently reparent into a cycle converge to the same acyclic tree', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const x = await mac.task({ title: 'X' });
    const y = await mac.task({ title: 'Y' });
    const z = await mac.task({ title: 'Z', parentId: x });
    await sync.settled();

    // Offline, each device makes a legal move; together they form X → Y → X.
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveTasks(tx, mac.ctx, { ids: [x], parent: y }));
      await inTx(phone.ctx, (tx) => moveTasks(tx, phone.ctx, { ids: [y], parent: x }));
    });
    expect((await queryTasks(mac.ctx, await mac.schema(), { ids: [x] }))[0]!.depth).toBeNull();

    // Each repairs independently (neither sees the other's repair first), then they sync again.
    let macRepair: Awaited<ReturnType<typeof repairCycles>> = [];
    let phoneRepair: typeof macRepair = [];
    await sync.concurrently(async () => {
      macRepair = (await maintenance(mac.ctx)).cycles;
      phoneRepair = (await maintenance(phone.ctx)).cycles;
    });
    expect(macRepair).toHaveLength(1);
    // [DATA-09] both sign the repair alike, so the two writes agree (ADR 087)
    for (const device of [mac, phone])
      expect((await storedRows(device, 'task', { id: macRepair[0]!.task }))[0]!.updated_by).toBe('repair');
    expect(macRepair.map((r) => r.task)).toEqual(phoneRepair.map((r) => r.task));

    const tree = await parentsOf(mac);
    expect(await parentsOf(phone)).toEqual(tree);
    expect(tree[macRepair[0]!.task]).toBeNull(); // the lowest id went to the top level (ADR 086)
    expect(await placesOf(phone)).toEqual(await placesOf(mac));
    expect(findCycles(new Map(Object.entries(tree) as [string, string | null][]))).toEqual([]);
    expect(tree[z]).toBe(x); // untouched subtree stays put
    expect((await queryTasks(mac.ctx, await mac.schema())).every((r) => r.depth !== null)).toBe(true);
  });

  it('[TREE-09] [TREE-10] a loop two devices make while one deletes the branch is repaired in the Trash, which then lists it (ADR 169)', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const x = await mac.task({ title: 'X' });
    const y = await mac.task({ title: 'Y' });
    await sync.settled();
    // The chaos test's seed 8, found at Phase 4's exit: X under Y here; Y under X there, and X's branch (Y in it) deleted.
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveTasks(tx, mac.ctx, { ids: [x], parent: y }));
      await inTx(phone.ctx, (tx) => moveTasks(tx, phone.ctx, { ids: [y], parent: x }));
      await inTx(phone.ctx, async (tx) => void (await deleteTasks(tx, phone.ctx, await phone.schema(), { ids: [x] })));
    });
    expect(await listTrash(mac.ctx)).toEqual([]); // the loop: no task is a branch's top
    let repairs: Awaited<ReturnType<typeof repairCycles>> = [];
    await sync.concurrently(async () => {
      repairs = (await maintenance(mac.ctx)).cycles;
      await maintenance(phone.ctx);
    });
    expect(repairs.map((r) => r.inTrash)).toEqual([true]);
    const tree = await parentsOf(mac);
    expect(await parentsOf(phone)).toEqual(tree);
    expect(findCycles(new Map(Object.entries(tree) as [string, string | null][]))).toEqual([]);
    expect((await listTrash(mac.ctx)).map((i) => [i.id, i.subtasks])).toEqual([[[x, y].sort()[0], 1]]);
  });

  it('[TREE-10] two loops, repaired on each replica on its own, converge to the same parents and keys (ADR 086)', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const [a, b, c, d] = [
      await mac.task({ title: 'A' }),
      await mac.task({ title: 'B' }),
      await mac.task({ title: 'C' }),
      await mac.task({ title: 'D' }),
    ];
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveTasks(tx, mac.ctx, { ids: [a], parent: b }));
      await inTx(mac.ctx, (tx) => moveTasks(tx, mac.ctx, { ids: [c], parent: d }));
      await inTx(phone.ctx, (tx) => moveTasks(tx, phone.ctx, { ids: [b], parent: a }));
      await inTx(phone.ctx, (tx) => moveTasks(tx, phone.ctx, { ids: [d], parent: c }));
    });
    let macRepair: Awaited<ReturnType<typeof repairCycles>> = [];
    let phoneRepair: typeof macRepair = [];
    await sync.concurrently(async () => {
      macRepair = await repairCycles(mac.ctx);
      phoneRepair = await repairCycles(phone.ctx);
    });
    const moved = [[a, b].sort()[0], [c, d].sort()[0]].sort();
    expect(macRepair.map((r) => r.task)).toEqual(moved);
    expect(phoneRepair.map((r) => r.task)).toEqual(moved);
    const places = await placesOf(mac);
    expect(await placesOf(phone)).toEqual(places);
    expect(moved.map((id) => places[id as string]?.[0])).toEqual([null, null]);
    expect(findCycles(new Map(Object.entries(await parentsOf(mac)) as [string, string | null][]))).toEqual([]);
  });
});
