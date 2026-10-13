import { afterEach, describe, expect, it } from 'vitest';
import { createProperty } from '../../packages/core/src/operations/properties';
import { createView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tasks';
import type { TestCore } from '../../packages/core/src/testing';
import { getView, type View, type ViewInput } from '../../packages/core/src/views';
import { createReplicas, type Replicas } from './harness';

// [PROP-14] A view's choice of chips and its chosen list are separate columns (ADR 100), so a switch on
// one device and a list edit on another both survive, on real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

const input = (v: View, change: Partial<ViewInput>): ViewInput => ({
  name: v.name, filter: v.filter, sort: v.sort, group_by: null, hierarchy_mode: v.hierarchy_mode, chips: v.chips, chip_props: v.chip_props, drop_rules: v.drop_rules, ...change,
});

describe('a view’s chips on two devices', () => {
  it('[PROP-14] one device switches to the default chips while the other adds a chosen one: both end on default, with the longer list kept', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    let id = '';
    await inTx(mac.ctx, async (tx) => {
      for (const key of ['priority', 'energy']) await createProperty(tx, mac.ctx, await mac.schema(), { key, name: key, type: 'text' });
    });
    await inTx(mac.ctx, async (tx) => {
      id = await createView(tx, mac.ctx, await mac.schema(), { pinned: true, name: 'Deep work', filter: { all: [] }, chips: 'chosen', chip_props: ['priority'] });
    });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => updateView(tx, mac.ctx, await mac.schema(), { id, view: input(await getView(mac.ctx, id), { chips: 'default' }) }));
      await inTx(phone.ctx, async (tx) => updateView(tx, phone.ctx, await phone.schema(), { id, view: input(await getView(phone.ctx, id), { chip_props: ['priority', 'energy'] }) }));
    });
    for (const t of [mac, phone]) {
      const v = await getView(t.ctx, id);
      expect([v.chips, v.chip_props]).toEqual(['default', ['priority', 'energy']]);
    }
  });
});
