import { afterEach, describe, expect, it } from 'vitest';
import { setInherited } from '../../packages/core/src/operations/settings';
import { inheritedFields } from '../../packages/core/src/settings';
import { inTx } from '../../packages/core/src/tasks';
import type { TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [DATA-31] ADR 084 decision 5 (Q27 A): each inherited field is its own setting row, on real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

describe('inherited fields under sync', () => {
  it('[DATA-31] two devices switch different fields at once: both switches survive on both', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setInherited(tx, mac.ctx, { field: 'do_date', inherited: true }));
      await inTx(phone.ctx, (tx) => setInherited(tx, phone.ctx, { field: 'deadline', inherited: false }));
    });
    for (const t of [mac, phone]) expect(await inheritedFields(t.ctx)).toEqual(['do_date', 'due_date', 'inbox', 'someday']);
  });
});
