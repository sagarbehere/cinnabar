import { parseFilter } from '../../packages/filter/src/index';
import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { seedThenRepair, storedRows, runOp, writtenElsewhere } from '../../packages/core/src/testing';
import { deleteView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tx';
import { getView, viewInputOf } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-09] ADR 084 (Q27 B): a save writes only the columns it changes, on real Evolu replicas (ADR 049);
// so an edit never brings back a view another device deleted (R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('view saves under sync', () => {
  it("[VIEW-18] [SYNC-06] a save of the name repairs what the stored view can't be read by, on both, beside another device's change to its filter (R-147, Q74)", async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const id = builtinViewId(mac.ctx, 'anytime');
    await writtenElsewhere(mac, 'view', id, { chip_props: 'not json' }); // a newer version's form, on both
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(phone, updateView, { id, view: asChanged({ name: 'Whenever' }) }); // only a rename: updateView adds the repair
      const parsed = parseFilter('open & #home', (await mac.schema()).filter);
      if (!parsed.ok) throw new Error(parsed.error.message);
      await runOp(mac, updateView, { id, view: asChanged({ filter: parsed.filter }) });
    });
    for (const t of [mac, phone]) {
      const v = await getView(t.ctx, id);
      expect([v.name, v.chip_props, v.unreadable ?? []]).toEqual(['Whenever', [], []]);
      expect(JSON.stringify(v.filter)).toContain('home');
    }
  });

  it('[DATA-09] one device renames a view while another changes its filter: both changes survive on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    await sync.settled();
    const id = builtinViewId(mac.ctx, 'anytime');
    await sync.concurrently(async () => {
      const onMac = await getView(mac.ctx, id);
      await runOp(mac, updateView, {
        id,
        view: asChanged({ ...viewInputOf(onMac, (await mac.schema()).filter), name: 'Whenever' }),
      });
      const onPhone = await getView(phone.ctx, id);
      const schema = await phone.schema();
      const parsed = parseFilter('open & no do & !someday & #home', schema.filter);
      if (!parsed.ok) throw new Error(parsed.error.message);
      await inTx(phone.ctx, (tx) =>
        updateView(tx, phone.ctx, schema, {
          id,
          view: asChanged({ ...viewInputOf(onPhone, schema.filter), filter: parsed.filter }),
        }),
      );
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
    await seedThenRepair(mac.ctx, { created: true });
    await sync.settled();
    const id = builtinViewId(mac.ctx, 'anytime');
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => deleteView(tx, mac.ctx, { id }));
      const onPhone = await getView(phone.ctx, id);
      await runOp(phone, updateView, {
        id,
        view: asChanged({ ...viewInputOf(onPhone, (await phone.schema()).filter), name: 'Whenever' }),
      });
    });
    const [row] = await storedRows(mac, 'view', { id });
    expect(await storedRows(phone, 'view', { id })).toEqual([row]);
    expect(row).toMatchObject({ name: 'Whenever', isDeleted: 1 }); // the rename is kept, in the deleted row an Undo would bring back
  });
});
