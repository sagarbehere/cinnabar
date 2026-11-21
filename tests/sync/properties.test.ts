import { afterEach, describe, expect, it } from 'vitest';
import { deleteProperty, renamePropertyKey, updateProperty } from '../../packages/core/src/operations/properties';
import { updateTask } from '../../packages/core/src/operations/tasks';
import { propertyByKey } from '../../packages/core/src/query';
import { optionId, readTask, runOp, storedRows } from '../../packages/core/src/testing';
import { twoWithTrip, type TwoReplicas } from './harness';

// [SYNC-05] [SYNC-07] [DATA-12] [PROP-16] Custom properties and their values under concurrent edits, on real Evolu replicas (ADR 049, R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** Two replicas sharing the fixture's properties and one task. */
const twoWithTask = async () => (sync = await twoWithTrip());

describe('custom property values on two replicas', () => {
  it('[SYNC-05] [DATA-20] concurrent edits of two different properties of one task both survive', async () => {
    const { mac, phone, task } = await twoWithTask();
    const p1 = optionId(await mac.schema(), 'priority', 'P1');
    await sync.concurrently(async () => {
      await runOp(mac, updateTask, { id: task, patch: { props: { priority: p1 } } });
      await runOp(phone, updateTask, { id: task, patch: { props: { estimate: 45 } } });
    });
    for (const device of [mac, phone])
      expect(await readTask(device, task)).toMatchObject({ priority: p1, estimate: 45 });
  });

  it('[SYNC-07] a key renamed on one device while the other edits values under the old key: both converge, no value lost', async () => {
    const { mac, phone, task } = await twoWithTask();
    const other = await mac.task({ title: 'Book train', props: { estimate: 30 } });
    await sync.settled();
    const estimate = propertyByKey(await mac.schema(), 'estimate', { flagged: true }).id;
    await sync.concurrently(async () => {
      await runOp(mac, renamePropertyKey, { id: estimate, key: 'effort', confirmed: true });
      await runOp(phone, updateTask, { id: task, patch: { props: { estimate: 45 } } }); // the phone still knows it as estimate
      await runOp(phone, updateTask, { id: other, patch: { props: { estimate: 60 } } });
    });
    expect(await storedRows(phone, 'property_def', { id: estimate })).toEqual(
      await storedRows(mac, 'property_def', { id: estimate }),
    );
    for (const device of [mac, phone]) {
      expect(propertyByKey(await device.schema(), 'effort', { flagged: true }).id).toBe(estimate);
      expect(await readTask(device, task)).toMatchObject({ effort: 45 });
      expect(await readTask(device, other)).toMatchObject({ effort: 60 });
    }
  });

  it('[DATA-12] an option removed on one device while the other sets it on a task: the value is kept, and no repair writes it away', async () => {
    const { mac, phone, task } = await twoWithTask();
    const s = await mac.schema();
    const priority = propertyByKey(s, 'priority', { flagged: true });
    const p4 = optionId(s, 'priority', 'P4');
    await sync.concurrently(async () => {
      await runOp(mac, updateProperty, {
        id: priority.id,
        edit: { options: priority.options.filter((o) => o.id !== p4) },
      }); // no task here has P4
      await runOp(phone, updateTask, { id: task, patch: { props: { priority: p4 } } });
    });
    await sync.maintainAll();
    for (const device of [mac, phone]) {
      expect(propertyByKey(await device.schema(), 'priority', { flagged: true }).options.map((o) => o.label)).toEqual([
        'P1',
        'P2',
        'P3',
      ]);
      expect(await readTask(device, task)).toMatchObject({ priority: p4 }); // shown as "Unknown option"; the option may come back
    }
  });

  it('[PROP-16] a property deleted on one device while the other writes its value: the devices agree, and the value stays out of sight with its property', async () => {
    const { mac, phone, task } = await twoWithTask();
    const other = await mac.task({ title: 'Book train', props: { estimate: 30 } });
    await sync.settled();
    const estimate = propertyByKey(await mac.schema(), 'estimate', { flagged: true }).id;
    await sync.concurrently(async () => {
      await runOp(mac, deleteProperty, { id: estimate });
      await runOp(phone, updateTask, { id: other, patch: { props: { estimate: 60 } } }); // the same row the delete clears
      await runOp(phone, updateTask, { id: task, patch: { props: { estimate: 45 } } }); // a row the delete never saw
    });
    expect(await storedRows(phone, 'task_prop', { property_id: estimate })).toEqual(
      await storedRows(mac, 'task_prop', { property_id: estimate }),
    );
    for (const device of [mac, phone]) {
      expect((await device.schema()).properties.map((p) => p.key)).not.toContain('estimate');
      for (const id of [task, other]) expect(await readTask(device, id)).not.toHaveProperty('estimate');
    }
  });
});
