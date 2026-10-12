import { parseFilter } from '../../packages/filter/src/index';
import { afterEach, describe, expect, it } from 'vitest';
import { startAccount } from '../../packages/core/src/maintenance';
import { updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tasks';
import type { TestCore } from '../../packages/core/src/testing';
import { getView } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { groupingOf } from '../../packages/core/src/grouping';
import { createReplicas, type Replicas } from './harness';

// [DATA-09] ADR 084 (Q27 B): a save writes only the columns it changes, on real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

describe('view saves under sync', () => {
  it('[DATA-09] one device renames a view while another changes its filter: both changes survive on both', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    await startAccount(mac.ctx, { created: true });
    await sync.settled();
    const id = builtinViewId(mac.ctx, 'anytime');
    await sync.concurrently(async () => {
      const onMac = await getView(mac.ctx, id);
      await inTx(mac.ctx, async (tx) => updateView(tx, mac.ctx, await mac.schema(), { id, view: { ...onMac, group_by: groupingOf(onMac), name: 'Whenever' } }));
      const onPhone = await getView(phone.ctx, id);
      const schema = await phone.schema();
      const parsed = parseFilter('open & no do & !someday & #home', schema.filter);
      if (!parsed.ok) throw new Error(parsed.error.message);
      await inTx(phone.ctx, (tx) => updateView(tx, phone.ctx, schema, { id, view: { ...onPhone, group_by: groupingOf(onPhone), filter: parsed.filter } }));
    });
    for (const t of [mac, phone]) {
      const v = await getView(t.ctx, id);
      expect(v.name).toBe('Whenever');
      expect(JSON.stringify(v.filter)).toContain('home');
    }
  });
});
