import { afterEach, describe, expect, it } from 'vitest';
import { changePropertyType, createProperty } from '../../packages/core/src/operations/properties';
import { inTx } from '../../packages/core/src/tx';
import { setPropertyTx } from '../../packages/core/src/tasks';
import { readTask, storedRows, type TestCore, runOp, writtenElsewhere } from '../../packages/core/src/testing';
import { taskPropId } from '../../packages/core/src/ids';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-41] A type change on one device races a value write on another (R-51, ADR 088 decision 1), on
// real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('a type change racing a value write', () => {
  it('[DATA-41] select → multi-select on one device while the other sets an option: both end with it as a list, the same rows', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await runOp(mac, createProperty, {
      key: 'f',
      name: 'F',
      type: 'select',
      options: [{ label: 'A' }, { label: 'B' }],
    });
    const task = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    const old = await phone.schema();
    const p = old.properties[0]!;
    const a = p.options.find((o) => o.label === 'A')!.id;
    await sync.concurrently(async () => {
      await runOp(mac, changePropertyType, { id: p.id, type: 'multi_select' });
      await inTx(phone.ctx, (tx) => setPropertyTx(tx, phone.ctx, old, task, 'f', a));
    });
    await sync.maintainAll();
    const rows = async (t: TestCore) =>
      (await storedRows(t, 'task_option', { task_id: task })).map((r) => [r.id, r.option_id, r.isDeleted]);
    expect(await rows(phone)).toEqual(await rows(mac));
    for (const t of [mac, phone]) expect((await readTask(t, task)).f).toEqual([a]);
  });

  it('[DATA-41] [PROP-10] a value of a shape no reader here takes survives both devices’ repairs as stored, read as no value on each', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const p = await runOp(mac, createProperty, { key: 'context', name: 'Context', type: 'text' });
    const id = await mac.task({ title: 'Plan trip' });
    const value = JSON.stringify({ rich: 'Phone', marks: ['bold'] }); // as a newer version could write a text value
    await writtenElsewhere(mac, 'task_prop', taskPropId(mac.ctx, id, p), {
      task_id: id,
      property_id: p,
      value,
      orphaned: null,
    });
    await sync.settled();
    await sync.maintainAll();
    for (const device of [mac, phone]) {
      expect((await storedRows(device, 'task_prop', { task_id: id }))[0]).toMatchObject({ value, orphaned: null });
      expect((await readTask(device, id)).context ?? null).toBeNull();
    }
  });
});
