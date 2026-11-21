import { afterEach, describe, expect, it } from 'vitest';
import { dateEditValue, dateValueGroup } from '../../packages/core/src/date-group';
import { createProperty } from '../../packages/core/src/operations/properties';
import { setPropertyValue } from '../../packages/core/src/operations/task-lists';
import { readTask, runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [PROP-27] ADR 200 decision 16: a date property's value with a time is one JSON value in one row, so whichever device writes
// later wins it whole (§4 rule 2, a value per row); every device reads the same time, and this build's repair sets nothing aside.

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** The stored value of Review on a task, as each device holds it. */
const storedOn = async (t: TestCore, task: string) => {
  const [row] = await storedRows(t, 'task_prop', { task_id: task });
  return row ? { value: row.value, orphaned: row.orphaned ?? null } : null;
};

/** A task with Review at 17:00 on the Mac, synced. */
async function timedTask(): Promise<{ task: string; set: (t: TestCore, value: unknown) => Promise<void> }> {
  const property = await runOp(sync.mac, createProperty, { key: 'review', name: 'Review', type: 'date' });
  const task = await sync.mac.task({ title: 'Send invoice' }, { asLeft: true });
  const set = (t: TestCore, value: unknown) => runOp(t, setPropertyValue, { ids: [task], id: property, value });
  await set(sync.mac, dateEditValue({ date: '2026-11-09', time: '17:00' }));
  await sync.settled();
  return { task, set };
}

describe('a date property’s time on two replicas (ADR 200 decision 16)', () => {
  it('[PROP-27] [SYNC-06] one device moves the date while the other sets a time: one device’s whole value wins, read alike on both', async () => {
    sync = await twoReplicas();
    const { task, set } = await timedTask();
    await sync.concurrently(async () => {
      await set(sync.mac, '2026-11-12'); // the date alone: keeps 17:00
      await set(sync.phone, dateEditValue({ time: '08:00' })); // the time alone: keeps 9 Nov
    });
    const [mac, phone] = [await storedOn(sync.mac, task), await storedOn(sync.phone, task)];
    expect(mac).toEqual(phone);
    const read = dateValueGroup(JSON.parse(String(mac?.value)));
    expect([
      ['2026-11-12', '17:00'],
      ['2026-11-09', '08:00'],
    ]).toContainEqual([read.date, read.time]);
    for (const t of [sync.mac, sync.phone])
      expect(await readTask(t, task)).toMatchObject({ review: read.date, review__time: read.time });
  });

  it('[PROP-27] [DATA-41] [SYNC-06] after a timed and an untimed value sync, every device’s repair keeps both: nothing is set aside', async () => {
    sync = await twoReplicas();
    const { task } = await timedTask();
    const plain = await sync.phone.task({ title: 'Plan trip' }, { asLeft: true });
    const property = (await sync.phone.schema()).properties[0]!.id;
    await runOp(sync.phone, setPropertyValue, { ids: [plain], id: property, value: '2026-11-10' });
    await sync.settled();
    await sync.maintainAll();
    for (const t of [sync.mac, sync.phone]) {
      expect(await storedOn(t, task)).toMatchObject({ orphaned: null });
      expect(await storedOn(t, plain)).toEqual({ value: '"2026-11-10"', orphaned: null });
      expect(await readTask(t, task)).toMatchObject({
        review: '2026-11-09',
        review__time: '17:00',
        review__zone: 'UTC',
        review__at: '2026-11-09T17:00:00.000Z',
      });
    }
  });
});
