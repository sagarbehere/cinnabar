import { afterEach, describe, expect, it } from 'vitest';
import { deleteTag, renameTag } from '../../packages/core/src/operations/tags';
import { changeTags } from '../../packages/core/src/operations/task-lists';
import { inTx } from '../../packages/core/src/tx';
import { readTask, storedRows, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [UI-65] [DATA-24] [DATA-25] Renaming and deleting a tag on every task that has it, while another device
// adds or removes it: one row per (task, tag), each converging on its own (ADR 049, R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** Two replicas, with "Plan trip" tagged #work and "Book train" untagged. */
async function twoWithTagged() {
  sync = await twoReplicas();
  const { mac, phone } = sync;
  const tagged = await mac.task({ title: 'Plan trip', tags: ['work'] });
  const other = await mac.task({ title: 'Book train' });
  await sync.settled();
  return { mac, phone, tagged, other };
}
const tagsOn = async (t: TestCore, id: string) => (await readTask(t, id)).tags;

describe('tags as a set, on two replicas', () => {
  it('[UI-65] [DATA-24] a rename on one device while the other adds the old tag to another task: the rename reaches the tasks it saw, the add is kept', async () => {
    const { mac, phone, tagged, other } = await twoWithTagged();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await renameTag(tx, mac.ctx, { from: 'work', to: 'job' })));
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [other], add: ['work'] }));
    });
    for (const device of [mac, phone]) {
      expect(await tagsOn(device, tagged)).toEqual(['job']);
      expect(await tagsOn(device, other)).toEqual(['work']); // made where the rename hadn't arrived: nothing is lost
    }
  });

  it('[UI-65] a rename on one device while the other takes the old tag off the same task: the task keeps the new name (OQ-22 (a))', async () => {
    const { mac, phone, tagged } = await twoWithTagged();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await renameTag(tx, mac.ctx, { from: 'work', to: 'job' })));
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [tagged], remove: ['work'] }));
    });
    for (const device of [mac, phone]) expect(await tagsOn(device, tagged)).toEqual(['job']);
  });

  it('[UI-65] [DATA-24] a delete on one device while the other adds the tag to another task: the add is kept', async () => {
    const { mac, phone, tagged, other } = await twoWithTagged();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => deleteTag(tx, mac.ctx, { tag: 'work' }));
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [other], add: ['work'] }));
    });
    for (const device of [mac, phone]) {
      expect(await tagsOn(device, tagged)).toEqual([]);
      expect(await tagsOn(device, other)).toEqual(['work']);
    }
  });

  it('[DATA-25] a delete on one device while the other removes and adds the tag again on the same task: one row, the devices agree', async () => {
    const { mac, phone, tagged } = await twoWithTagged();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => deleteTag(tx, mac.ctx, { tag: 'work' }));
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [tagged], remove: ['work'] }));
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [tagged], add: ['work'] }));
    });
    const rows = await storedRows(mac, 'task_tag', { task_id: tagged });
    expect(rows).toHaveLength(1);
    expect(await storedRows(phone, 'task_tag', { task_id: tagged })).toEqual(rows);
    expect(await tagsOn(phone, tagged)).toEqual(await tagsOn(mac, tagged));
  });
});
