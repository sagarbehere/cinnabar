import { afterEach, describe, expect, it } from 'vitest';
import { taskPropId } from '../../packages/core/src/ids';
import { maintenance } from '../../packages/core/src/maintenance';
import { changeOption } from '../../packages/core/src/operations/tasks';
import { inTx } from '../../packages/core/src/tasks';
import { addMockProperties, optionId, readTask, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [DATA-40] A multi-select value as one row per chosen option (ADR 084 decision 6, ADR 087 decision 6),
// on real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

/** Two replicas sharing the fixture's properties and one task holding Laptop for Context. */
async function twoWithTask() {
  sync = await createReplicas(['mac-studio', 'iphone']);
  const mac = sync.devices['mac-studio'] as TestCore;
  const phone = sync.devices.iphone as TestCore;
  await addMockProperties(mac);
  const s = await mac.schema();
  const [laptop, phoneOpt, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [string, string, string];
  const task = await mac.task({ title: 'Plan trip', props: { context: [laptop] } });
  await sync.settled();
  return { mac, phone, task, laptop, phoneOpt, errand };
}

const context = async (t: TestCore, task: string) => (await readTask(t, task)).context;

describe('multi-select values under sync', () => {
  it('[DATA-40] one device adds an option while the other removes another: both edits survive on both', async () => {
    const { mac, phone, task, laptop, phoneOpt } = await twoWithTask();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => changeOption(tx, mac.ctx, await mac.schema(), { ids: [task], key: 'context', add: [phoneOpt] }));
      await inTx(phone.ctx, async (tx) => changeOption(tx, phone.ctx, await phone.schema(), { ids: [task], key: 'context', remove: [laptop] }));
    });
    for (const t of [mac, phone]) expect(await context(t, task)).toEqual([phoneOpt]);
  });

  it('[DATA-40] two devices add different options at once: both are kept on both', async () => {
    const { mac, phone, task, laptop, phoneOpt, errand } = await twoWithTask();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => changeOption(tx, mac.ctx, await mac.schema(), { ids: [task], key: 'context', add: [phoneOpt] }));
      await inTx(phone.ctx, async (tx) => changeOption(tx, phone.ctx, await phone.schema(), { ids: [task], key: 'context', add: [errand] }));
    });
    for (const t of [mac, phone]) expect(await context(t, task)).toEqual([laptop, phoneOpt, errand]);
  });

  it('[DATA-40] a list an older version wrote, moved on both devices at once: the same rows on both, the list cleared', async () => {
    const { mac, phone, task, phoneOpt, errand } = await twoWithTask();
    const p = (await mac.schema()).properties.find((x) => x.key === 'context')!;
    // As an older version writes it: the whole list in the task's `task_prop` row.
    await mac.storage.mutate([{ type: 'upsert', table: 'task_prop', id: taskPropId(mac.ctx, task, p.id), values: { task_id: task, property_id: p.id, value: JSON.stringify([errand, phoneOpt]), isDeleted: 0 } }]);
    await sync.settled();
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    const rows = async (t: TestCore) => (await storedRows(t, 'task_option', { task_id: task })).map((r) => [r.id, r.option_id, r.isDeleted]);
    expect(await rows(phone)).toEqual(await rows(mac));
    for (const t of [mac, phone]) {
      expect(await context(t, task)).toEqual([phoneOpt, errand]); // the list, in the property's order; Laptop gone
      expect((await storedRows(t, 'task_prop', { task_id: task, property_id: p.id }))[0]?.value).toBeNull();
    }
  });
});
