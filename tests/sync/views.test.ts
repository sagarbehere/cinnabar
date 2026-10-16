import { parseFilter } from '../../packages/filter/src/index';
import { afterEach, describe, expect, it } from 'vitest';
import { startAccount } from '../../packages/core/src/maintenance';
import { deleteView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tasks';
import { storedRows } from '../../packages/core/src/testing';
import { getView } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { groupingOf } from '../../packages/core/src/grouping';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-09] ADR 084 (Q27 B): a save writes only the columns it changes, on real Evolu replicas (ADR 049);
// so an edit never brings back a view another device deleted (R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('view saves under sync', () => {
  it('[DATA-09] one device renames a view while another changes its filter: both changes survive on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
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

  it('[DATA-09] one device deletes a view while another renames it: the rename writes only the name, so the view stays deleted on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await startAccount(mac.ctx, { created: true });
    await sync.settled();
    const id = builtinViewId(mac.ctx, 'anytime');
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => deleteView(tx, mac.ctx, { id }));
      const onPhone = await getView(phone.ctx, id);
      await inTx(phone.ctx, async (tx) => updateView(tx, phone.ctx, await phone.schema(), { id, view: { ...onPhone, group_by: groupingOf(onPhone), name: 'Whenever' } }));
    });
    const [row] = await storedRows(mac, 'view', { id });
    expect(await storedRows(phone, 'view', { id })).toEqual([row]);
    expect(row).toMatchObject({ name: 'Whenever', isDeleted: 1 }); // the rename is kept, in the deleted row an Undo would bring back
  });
});
