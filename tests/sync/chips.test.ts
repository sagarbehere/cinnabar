import { sortingOf } from '../../packages/core/src/sorting';
import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { createProperty } from '../../packages/core/src/operations/properties';
import { createView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tx';
import { runOp } from '../../packages/core/src/testing';
import { getView, type View, type ViewInput } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [PROP-14] A view's choice of chips and its chosen list are separate columns (ADR 100), so a switch on
// one device and a list edit on another both survive, on real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

const input = (v: View, change: Partial<ViewInput>): ViewInput => ({
  name: v.name,
  filter: v.filter,
  sort: sortingOf(v),
  group_by: null,
  hierarchy_mode: v.hierarchy_mode,
  chips: v.chips,
  chip_props: v.chip_props,
  drop_rules: v.drop_rules,
  ...change,
});

describe('a view’s chips on two devices', () => {
  it('[PROP-14] one device switches to the default chips while the other adds a chosen one: both end on default, with the longer list kept', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    let id = '';
    await inTx(mac.ctx, async (tx) => {
      for (const key of ['priority', 'energy'])
        await createProperty(tx, mac.ctx, await mac.schema(), { key, name: key, type: 'text' });
    });
    id = await runOp(mac, createView, {
      pinned: true,
      name: 'Deep work',
      filter: { all: [] },
      chips: 'chosen',
      chip_props: ['priority'],
    });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateView, { id, view: asChanged(input(await getView(mac.ctx, id), { chips: 'default' })) });
      await runOp(phone, updateView, {
        id,
        view: asChanged(input(await getView(phone.ctx, id), { chip_props: ['priority', 'energy'] })),
      });
    });
    for (const t of [mac, phone]) {
      const v = await getView(t.ctx, id);
      expect([v.chips, v.chip_props]).toEqual(['default', ['priority', 'energy']]);
    }
  });
});
