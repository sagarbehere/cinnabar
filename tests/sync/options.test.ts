import { afterEach, describe, expect, it } from 'vitest';
import { taskPropId } from '../../packages/core/src/ids';
import { changeOption } from '../../packages/core/src/operations/task-lists';
import { updateTask } from '../../packages/core/src/operations/tasks';
import {
  optionId,
  propertyIdOf,
  readTask,
  storedRows,
  type TestCore,
  writtenElsewhere,
  runOp,
} from '../../packages/core/src/testing';
import { twoWithTrip, type TwoReplicas } from './harness';

// [DATA-40] A multi-select value as one row per chosen option (ADR 084 decision 6, ADR 087 decision 6),
// on real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** Two replicas sharing the fixture's properties and one task holding Laptop for Context. */
async function twoWithTask() {
  const pair = await twoWithTrip((s) => ({ context: [optionId(s, 'context', 'Laptop')] }));
  sync = pair;
  const s = await pair.mac.schema();
  const [laptop, phoneOpt, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [
    string,
    string,
    string,
  ];
  return { mac: pair.mac, phone: pair.phone, task: pair.task, laptop, phoneOpt, errand };
}

const context = async (t: TestCore, task: string) => (await readTask(t, task)).context;

describe('multi-select values under sync', () => {
  it('[DATA-40] one device adds an option while the other removes another: both edits survive on both', async () => {
    const { mac, phone, task, laptop, phoneOpt } = await twoWithTask();
    await sync.concurrently(async () => {
      await runOp(mac, changeOption, { ids: [task], id: await propertyIdOf(mac, 'context'), add: [phoneOpt] });
      await runOp(phone, changeOption, { ids: [task], id: await propertyIdOf(phone, 'context'), remove: [laptop] });
    });
    for (const t of [mac, phone]) expect(await context(t, task)).toEqual([phoneOpt]);
  });

  it('[AGENT-16] [DATA-40] the agent adds an option through update_task’s delta while the Mac removes another: both survive (ADR 129)', async () => {
    const { mac, phone: agent, task, laptop, phoneOpt } = await twoWithTask(); // the second replica stands for the agent's
    await sync.concurrently(async () => {
      await runOp(agent, updateTask, {
        id: task,
        patch: { props: { context: { add: [phoneOpt] } }, tags: { add: ['calls'] } },
      });
      await runOp(mac, changeOption, { ids: [task], id: await propertyIdOf(mac, 'context'), remove: [laptop] });
    });
    for (const t of [mac, agent])
      expect(await readTask(t, task)).toMatchObject({ context: [phoneOpt], tags: expect.arrayContaining(['calls']) });
  });

  it('[DATA-40] two devices add different options at once: both are kept on both', async () => {
    const { mac, phone, task, laptop, phoneOpt, errand } = await twoWithTask();
    await sync.concurrently(async () => {
      await runOp(mac, changeOption, { ids: [task], id: await propertyIdOf(mac, 'context'), add: [phoneOpt] });
      await runOp(phone, changeOption, { ids: [task], id: await propertyIdOf(phone, 'context'), add: [errand] });
    });
    for (const t of [mac, phone]) expect(await context(t, task)).toEqual([laptop, phoneOpt, errand]);
  });

  it('[DATA-40] a list an older version wrote, moved on both devices at once: the same rows on both, the list cleared', async () => {
    const { mac, phone, task, phoneOpt, errand } = await twoWithTask();
    const p = (await mac.schema()).properties.find((x) => x.key === 'context')!;
    // As an older version writes it: the whole list in the task's `task_prop` row.
    await writtenElsewhere(mac, 'task_prop', taskPropId(mac.ctx, task, p.id), {
      task_id: task,
      property_id: p.id,
      value: JSON.stringify([errand, phoneOpt]),
      isDeleted: 0,
    });
    await sync.settled();
    await sync.maintainAll();
    const rows = async (t: TestCore) =>
      (await storedRows(t, 'task_option', { task_id: task })).map((r) => [r.id, r.option_id, r.isDeleted]);
    expect(await rows(phone)).toEqual(await rows(mac));
    for (const t of [mac, phone]) {
      expect(await context(t, task)).toEqual([phoneOpt, errand]); // the list, in the property's order; Laptop gone
      expect((await storedRows(t, 'task_prop', { task_id: task, property_id: p.id }))[0]?.value).toBeNull();
    }
  });
});
