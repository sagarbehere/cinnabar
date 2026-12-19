// [UI-124] What opening a task's address does (ADR 250 decision 18), as the tasks are now: it never writes.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { linkOutcome } from './link-outcome';
import { NOT_LIVE_WORDS } from './task-as-read';
import { completeTasks, deleteTasks } from './operations/tasks';
import { purgeTask } from './operations/trash';
import { doneCopyStored, inheritingCore, repeatStored, runOp, storedRows, type TestCore } from './testing';
import { inTx } from './tx';

const complete = async (t: TestCore, ...ids: string[]) =>
  inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids })));

describe('[UI-124] opening a task’s address', () => {
  it('[UI-124] a live task is selected, open or done, a done copy too (a link names a task to look at)', async () => {
    const t = await inheritingCore();
    const open = await t.task({ title: 'Plan trip' });
    const done = await t.task({ title: 'Renew passport' });
    await complete(t, done);
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, series, 'FREQ=DAILY');
    const copy = await doneCopyStored(t, series, '2026-09-26');
    const s = await t.schema();
    for (const id of [open, done, series, copy])
      expect(await linkOutcome(t.ctx, s, id)).toEqual({ kind: 'task', select: id });
  });

  it('[UI-124] one in the Trash says so; one deleted for good, or never here, says it isn’t on this device; nothing is written', async () => {
    const t = await inheritingCore();
    const trashed = await t.task({ title: 'Old plan' });
    await runOp(t, deleteTasks, { ids: [trashed] });
    const s = await t.schema();
    const before = JSON.stringify(await storedRows(t, 'task'));
    expect(await linkOutcome(t.ctx, s, trashed)).toEqual({ kind: 'trash', say: 'That task is in the Trash' });
    expect(await linkOutcome(t.ctx, s, 'not-synced-here-yet000')).toEqual({ kind: 'gone', say: NOT_LIVE_WORDS.gone });
    expect(JSON.stringify(await storedRows(t, 'task'))).toBe(before);
    await inTx(t.ctx, async (tx) => void (await purgeTask(tx, t.ctx, { id: trashed })));
    expect(await linkOutcome(t.ctx, await t.schema(), trashed)).toEqual({ kind: 'gone', say: NOT_LIVE_WORDS.gone });
    expect(NOT_LIVE_WORDS.gone).toBe('That task isn’t on this device: deleted for good, or not synced here yet');
  });
});
