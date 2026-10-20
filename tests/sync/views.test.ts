import { parseFilter } from '../../packages/filter/src/index';
import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { startAccount } from '../../packages/core/src/maintenance';
import { deleteView, updateView } from '../../packages/core/src/operations/views';
import { inTx } from '../../packages/core/src/tasks';
import { storedRows, runOp, writtenElsewhere } from '../../packages/core/src/testing';
import { getView, viewInputOf } from '../../packages/core/src/views';
import type { ViewSort } from '../../packages/core/src/sorting';
import { builtinViewId } from '../../packages/core/src/ids';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-09] ADR 084 (Q27 B): a save writes only the columns it changes, on real Evolu replicas (ADR 049);
// so an edit never brings back a view another device deleted (R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('view saves under sync', () => {
  it('[VIEW-11] [SYNC-06] a sort the phone repaired by saving isn\'t rewritten by the Mac\'s later save of the name, from its editor opened before (R-147, Q74)', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await startAccount(mac.ctx, { created: true });
    const id = builtinViewId(mac.ctx, 'anytime');
    await writtenElsewhere(mac, 'view', id, { sort: JSON.stringify({ kind: 'smart' }) }); // a newer version's sort, on both
    await sync.settled();
    const fields: ViewSort = { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] };
    await runOp(phone, updateView, { id, view: asChanged({ sort: fields }) }); // the phone's save repairs it
    await sync.settled();
    await runOp(mac, updateView, { id, view: asChanged({ name: 'Whenever' }) }); // the Mac's editor, opened on the old sort, sends its rename
    await sync.settled();
    for (const t of [mac, phone]) expect(await getView(t.ctx, id)).toMatchObject({ name: 'Whenever', sort: fields });
  });

  it('[DATA-09] one device renames a view while another changes its filter: both changes survive on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await startAccount(mac.ctx, { created: true });
    await sync.settled();
    const id = builtinViewId(mac.ctx, 'anytime');
    await sync.concurrently(async () => {
      const onMac = await getView(mac.ctx, id);
      await runOp(mac, updateView, { id, view: asChanged({ ...viewInputOf(onMac), name: 'Whenever' }) });
      const onPhone = await getView(phone.ctx, id);
      const schema = await phone.schema();
      const parsed = parseFilter('open & no do & !someday & #home', schema.filter);
      if (!parsed.ok) throw new Error(parsed.error.message);
      await inTx(phone.ctx, (tx) => updateView(tx, phone.ctx, schema, { id, view: asChanged({ ...viewInputOf(onPhone), filter: parsed.filter }) }));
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
      await runOp(phone, updateView, { id, view: asChanged({ ...viewInputOf(onPhone), name: 'Whenever' }) });
    });
    const [row] = await storedRows(mac, 'view', { id });
    expect(await storedRows(phone, 'view', { id })).toEqual([row]);
    expect(row).toMatchObject({ name: 'Whenever', isDeleted: 1 }); // the rename is kept, in the deleted row an Undo would bring back
  });
});
