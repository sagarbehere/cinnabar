import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { seedThenRepair } from '../../packages/core/src/testing';
import { deleteView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tx';
import { getView, loadViews, viewInputOf } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { twoReplicas, type TwoReplicas } from './harness';

// [VIEW-02] ADR 083 (R-45): built-in views are written only when an account is created, on real
// Evolu replicas through a relay (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('built-in views under sync', () => {
  it('[VIEW-02] a device opening the account before it has synced writes nothing, so the account’s own edits and deletions of built-ins survive', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    sync.relay.hold(); // the phone is offline, as a device restored from the recovery phrase starts
    await seedThenRepair(mac.ctx, { created: true });
    const today = builtinViewId(mac.ctx, 'today');
    const upcoming = builtinViewId(mac.ctx, 'upcoming');
    const schema = await mac.schema();
    const view = await getView(mac.ctx, today);
    await inTx(mac.ctx, (tx) =>
      updateView(tx, mac.ctx, schema, {
        id: today,
        view: asChanged({ ...viewInputOf(view, schema.filter), name: 'My day' }),
      }),
    );
    await inTx(mac.ctx, (tx) => deleteView(tx, mac.ctx, { id: upcoming }));
    await seedThenRepair(phone.ctx, { created: false }); // a start's seeding and repairs on the phone: an account it didn't create
    sync.relay.release();
    await sync.settled();
    for (const t of [mac, phone]) {
      const names = (await loadViews(t.ctx)).map((v) => v.name);
      expect(names).toContain('My day');
      expect(names).not.toContain('Today');
      expect(names).not.toContain('Upcoming');
    }
  });
});
