import { parseFilter } from '../../packages/filter/src/index';
import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { findCycles } from '../../packages/core/src/cycles';
import { builtinViewId } from '../../packages/core/src/ids';
import { seedThenRepair, runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import { renamePropertyKey } from '../../packages/core/src/operations/properties';
import { moveTasks } from '../../packages/core/src/operations/tasks';
import { updateView } from '../../packages/core/src/operations/views';
import { propertyByKey, type Schema } from '../../packages/core/src/query';
import { inTx } from '../../packages/core/src/tx';
import { getView, viewInputOf, viewNeedsRepair } from '../../packages/core/src/views';
import { replicas, twoReplicas, twoWithTrip, type Replicas, type TwoReplicas } from './harness';

// Reparent races and a key rename racing a view's edit, on real Evolu replicas (Phase 4's exit,
// docs/phases.md): the cases the other sync tests leave out.

let sync: TwoReplicas | Replicas | undefined;
afterEach(() => sync?.close());

/** Every task's stored place, parent and key, deleted ones included. */
const placesOf = async (t: TestCore): Promise<Record<string, [string | null, string]>> =>
  Object.fromEntries(
    (await storedRows(t, 'task')).map((r) => [r.id as string, [r.parent_id as string | null, r.order_key as string]]),
  );
const parentsOf = async (t: TestCore) =>
  new Map(Object.entries(await placesOf(t)).map(([id, [parent]]) => [id, parent]));

/** The filter text parsed, as a device that types it would. */
function filterOf(schema: Schema, text: string) {
  const parsed = parseFilter(text, schema.filter);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.filter;
}

describe('races on several replicas', () => {
  it('[SYNC-06] [TREE-05] one task moved under two different parents at once: one place on both, parent and key from the same move (§4 rule 6)', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const [p1, p2, t] = [
      await mac.task({ title: 'Home' }),
      await mac.task({ title: 'Work' }),
      await mac.task({ title: 'Call Sam' }),
    ];
    await mac.task({ title: 'Paint fence', parentId: p1 });
    await mac.task({ title: 'Send report', parentId: p2 });
    await sync.settled();
    const moves: unknown[] = [];
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveTasks(tx, mac.ctx, { ids: [t], parent: p1 }));
      await inTx(phone.ctx, (tx) => moveTasks(tx, phone.ctx, { ids: [t], parent: p2 }));
      for (const device of [mac, phone]) moves.push((await placesOf(device))[t]);
    });
    const place = (await placesOf(mac))[t];
    expect(await placesOf(phone)).toEqual(await placesOf(mac));
    expect(moves).toContainEqual(place); // never one move's parent with the other's key
  });

  it('[TREE-10] three devices that each make one legal move, together a loop: one acyclic tree on all three', async () => {
    const s = (sync = await replicas(['mac-studio', 'iphone', 'firefox']));
    const [mac, phone, web] = [s.devices['mac-studio'], s.devices.iphone, s.devices.firefox] as TestCore[];
    const [a, b, c] = [
      await mac!.task({ title: 'A' }),
      await mac!.task({ title: 'B' }),
      await mac!.task({ title: 'C' }),
    ];
    await s.settled();
    await s.concurrently(async () => {
      await inTx(mac!.ctx, (tx) => moveTasks(tx, mac!.ctx, { ids: [a], parent: b }));
      await inTx(phone!.ctx, (tx) => moveTasks(tx, phone!.ctx, { ids: [b], parent: c }));
      await inTx(web!.ctx, (tx) => moveTasks(tx, web!.ctx, { ids: [c], parent: a }));
    });
    expect(findCycles(await parentsOf(mac!))).toHaveLength(1);
    await s.maintainAll(); // each repairs on its own, before seeing the others' repairs
    const places = await placesOf(mac!);
    for (const device of [phone!, web!]) expect(await placesOf(device)).toEqual(places);
    expect(findCycles(await parentsOf(mac!))).toEqual([]);
    expect(places[[a, b, c].sort()[0]!]?.[0]).toBeNull(); // the lowest id went to the top level (ADR 086)
  });

  it('[SYNC-07] [PROP-06] a key renamed on one device while the other edits a view under the old key: the devices agree, and the view is renamed or needs repair, never on another property', async () => {
    const { mac, phone } = (sync = await twoWithTrip());
    await seedThenRepair(mac.ctx, { created: true });
    const id = builtinViewId(mac.ctx, 'anytime');
    const view = await getView(mac.ctx, id);
    await runOp(mac, updateView, {
      id,
      view: asChanged({
        ...viewInputOf(view, (await mac.schema()).filter),
        filter: filterOf(await mac.schema(), 'open & estimate > 10'),
      }),
    });
    await sync.settled();
    const estimate = propertyByKey(await mac.schema(), 'estimate', { flagged: true }).id;
    await sync.concurrently(async () => {
      await runOp(mac, renamePropertyKey, { id: estimate, key: 'effort', confirmed: true });
      const schema = await phone.schema(); // the phone still knows it as estimate
      const onPhone = await getView(phone.ctx, id);
      await inTx(phone.ctx, (tx) =>
        updateView(tx, phone.ctx, schema, {
          id,
          view: asChanged({ ...viewInputOf(onPhone, schema.filter), filter: filterOf(schema, 'open & estimate > 20') }),
        }),
      );
    });
    expect(await storedRows(phone, 'view', { id })).toEqual(await storedRows(mac, 'view', { id }));
    for (const device of [mac, phone]) {
      const schema = await device.schema();
      const filter = JSON.stringify((await getView(device.ctx, id)).filter);
      // The later write wins the filter (§4 rule 2: a view's filter is one whole value), here the phone's
      // under the old key, so the view reads as needing repair: shown so, nothing lost, nothing matched wrongly.
      expect(filter.includes('"effort"') || viewNeedsRepair(schema, await getView(device.ctx, id))).toBe(true);
      expect(schema.properties.some((p) => p.key === 'estimate')).toBe(false);
    }
  });
});
