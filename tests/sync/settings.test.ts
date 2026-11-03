import { afterEach, describe, expect, it } from 'vitest';
import { setBuiltinChip, setInherited, setPProperty } from '../../packages/core/src/operations/settings';
import { propertyForP } from '../../packages/core/src/property-for-p';
import { inheritedFields } from '../../packages/core/src/settings';
import { inTx } from '../../packages/core/src/tx';
import { addMockProperties, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-31] ADR 084 decision 5 (Q27 A): each inherited field is its own setting row, on real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('inherited fields under sync', () => {
  it('[DATA-31] two devices switch different fields at once: both switches survive on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setInherited(tx, mac.ctx, { field: 'do_date', inherited: true }));
      await inTx(phone.ctx, (tx) => setInherited(tx, phone.ctx, { field: 'deadline', inherited: false }));
    });
    for (const t of [mac, phone]) expect(await inheritedFields(t.ctx)).toEqual(['do_date', 'due_date', 'inbox', 'someday']);
  });
});

describe('a built-in field’s chip under sync (ADR 190)', () => {
  it('[PROP-13] two devices switch Notes’ default chip at once: one row, the later write winning, the same on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setBuiltinChip(tx, mac.ctx, { field: 'notes', chip: false }));
      await inTx(phone.ctx, (tx) => setBuiltinChip(tx, phone.ctx, { field: 'notes', chip: true }));
    });
    const shown = await Promise.all([mac, phone].map(async (t) => (await t.schema()).builtinChips.map((c) => [c.key, c.show_as_chip])));
    expect(shown[0]).toEqual(shown[1]); // one row: both read the same value
  });
});

describe('the property P sets under sync', () => {
  it('[PROP-23] two devices move P to different properties at once: both end with the same one, the later write winning (ADR 108)', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await addMockProperties(mac);
    await sync.settled();
    const bind = async (t: TestCore, key: string) => {
      const schema = await t.schema();
      const { id } = schema.properties.find((p) => p.key === key)!;
      await inTx(t.ctx, (tx) => setPProperty(tx, t.ctx, schema, { id, on: true }));
    };
    await sync.concurrently(async () => {
      await bind(mac, 'energy');
      await bind(phone, 'estimate');
    });
    const keys = await Promise.all([mac, phone].map(async (t) => propertyForP(await t.schema())?.key));
    expect(keys[0]).toBe(keys[1]);
    expect(['energy', 'estimate']).toContain(keys[0]);
  });
});
