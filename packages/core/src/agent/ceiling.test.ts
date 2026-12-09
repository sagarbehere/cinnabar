// [AGENT-30] A token's task ceiling per rolling hour (ADR 250 decision 8, Amendment 2 point 3).
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { completeTasks, deleteTasks, updateTasks } from '../operations/tasks';
import { renameTag } from '../operations/tags';
import { updateProperty } from '../operations/properties';
import { propertyByKey } from '../query';
import type { LocalMutation } from '@cinnabar/storage/adapter';
import {
  addMockProperties,
  coreOn,
  storedLocally,
  createTestCore,
  movableClock,
  optionId,
  repeatStored,
  runOp,
  type TestCore,
} from '../testing';
import { inTx, type Tx } from '../tx';
import {
  byteLimit,
  typedCeiling,
  typedCount,
  ceilingRefusal,
  ceilingQuestion,
  ceilingText,
  ceilingUsed,
  DEFAULT_CEILING,
  doneRow,
  staleDoneRows,
  stepCount,
  type Counted,
} from './ceiling';

/** `_agent_done` rows stored as the runner commits them, or as another version or damage left them. */
async function done(t: TestCore, ...rows: LocalMutation[]): Promise<void> {
  for (const r of rows) if (r.type === 'upsert') await storedLocally(t, '_agent_done', r.id, r.values);
}

/** What a step counts toward the ceiling, as the runner counts it before its rows are written. */
async function counted(t: TestCore, step: (tx: Tx) => Promise<unknown>): Promise<number> {
  const schema = await t.schema();
  let n = -1;
  await inTx(t.ctx, async (tx) => void (await step(tx)), {
    commitWith: async (set) => ((n = (await stepCount(t.ctx, schema, set)).count), []),
  });
  return n;
}

describe('[AGENT-30] the tasks a step changed', () => {
  it('[AGENT-30] an update counts each task once, whatever rows it wrote for it', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const ids = [await t.task({ title: 'A' }), await t.task({ title: 'B' }), await t.task({ title: 'C' })];
    const patch = {
      do_date: FIXTURE_TODAY,
      tags: { add: ['home'] },
      props: { priority: optionId(s, 'priority', 'P1') },
    };
    expect(await counted(t, (tx) => updateTasks(tx, t.ctx, s, { ids, patch }))).toBe(3);
  });

  it('[AGENT-30] [DATA-57] a series completed counts the series and the done copies of it and of its subtask (completed and reset in one step, the subtask itself ends as it was)', async () => {
    const t = createTestCore();
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await t.task({ title: 'Fill can', parentId: series });
    await repeatStored(t, series, 'FREQ=DAILY');
    expect(
      await counted(t, async (tx) => completeTasks(tx, t.ctx, await t.schema(), { ids: [series], subtasks: 'all' })),
    ).toBe(3);
  });

  it('[AGENT-30] a tag renamed counts every task that had it, the Trash’s too', async () => {
    const t = createTestCore();
    await t.task({ title: 'A', tags: ['home'] });
    const gone = await t.task({ title: 'B', tags: ['home'] });
    await runOp(t, deleteTasks, { ids: [gone] });
    expect(await counted(t, (tx) => renameTag(tx, t.ctx, { from: 'home', to: 'house' }))).toBe(2);
  });

  it('[AGENT-30] an option relabelled or moved counts the tasks that carry it, the Trash’s too; one added changes no task and counts one', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = propertyByKey(s, 'priority', { flagged: true });
    const [p1, p2] = [optionId(s, 'priority', 'P1'), optionId(s, 'priority', 'P2')];
    await t.task({ title: 'A', props: { priority: p1 } });
    const b = await t.task({ title: 'B', props: { priority: p1 } });
    await t.task({ title: 'C', props: { priority: p2 } });
    await runOp(t, deleteTasks, { ids: [b] });
    const relabel = p.options.map((o) => (o.id === p1 ? { ...o, label: 'Urgent' } : o));
    expect(await counted(t, (tx) => updateProperty(tx, t.ctx, s, { id: p.id, edit: { options: relabel } }))).toBe(2);
    const s2 = await t.schema();
    const swapped = [...propertyByKey(s2, 'priority', { flagged: true }).options];
    [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!]; // P1 and P2 change places
    expect(await counted(t, (tx) => updateProperty(tx, t.ctx, s2, { id: p.id, edit: { options: swapped } }))).toBe(3);
    const s3 = await t.schema();
    const added = [...propertyByKey(s3, 'priority', { flagged: true }).options, { label: 'P5' }];
    expect(await counted(t, (tx) => updateProperty(tx, t.ctx, s3, { id: p.id, edit: { options: added } }))).toBe(1);
  });
});

/** A count of `tasks` tasks and no bytes. */
const tasksOnly = (tasks: number): Counted => ({ tasks, bytes: 0 });

describe('[AGENT-30] the rolling hour', () => {
  it('[AGENT-30] [AGENT-45] counts a token’s steps of the last hour, tasks and bytes, by the clock; a restart keeps them; another token’s apart', async () => {
    const clock = movableClock('2026-09-27T09:00:00.000Z');
    const t = coreOn(createTestCore().storage, {}, clock);
    await done(t, doneRow(t.ctx, 'tok', { tasks: 40, bytes: 4_000 }));
    clock.set('2026-09-27T09:30:00.000Z');
    await done(t, doneRow(t.ctx, 'tok', { tasks: 25, bytes: 500 }), doneRow(t.ctx, 'other', { tasks: 99, bytes: 9 }));
    expect(await ceilingUsed(t.ctx, 'tok')).toEqual({ tasks: 65, bytes: 4_500 });
    const restarted = coreOn(t.storage, {}, clock); // a second context over the same storage
    expect(await ceilingUsed(restarted.ctx, 'tok')).toEqual({ tasks: 65, bytes: 4_500 });
    clock.set('2026-09-27T10:15:00.000Z');
    expect(await ceilingUsed(t.ctx, 'tok')).toEqual({ tasks: 25, bytes: 500 });
    clock.set('2026-09-27T08:00:00.000Z'); // the clock set back: the rows ahead of it still count
    expect(await ceilingUsed(t.ctx, 'tok')).toEqual({ tasks: 65, bytes: 4_500 });
  });

  it('[AGENT-30] [AGENT-45] rows older than a day or more than a day ahead, or whose time or count can’t be read, are pruned or count for nothing', async () => {
    const clock = movableClock('2026-09-26T08:00:00.000Z');
    const t = coreOn(createTestCore().storage, {}, clock);
    const old = doneRow(t.ctx, 'tok', tasksOnly(5));
    clock.set('2026-09-27T09:00:00.000Z');
    const fresh = doneRow(t.ctx, 'tok', { tasks: 7, bytes: 70 });
    const row = (values: Record<string, unknown>) => ({
      type: 'upsert' as const,
      table: '_agent_done' as const,
      id: t.ctx.ids(),
      values: { token: 'tok', ...values } as never,
    });
    const bad = row({ at: 'yesterday', tasks: 3 }); // as another version or a damaged row might hold it
    const odd = row({ at: clock.now(), tasks: 'many', bytes: 'lots' });
    const older = row({ at: clock.now(), tasks: 2 }); // written before the bytes were counted: none
    const strange = row({ at: clock.now(), tasks: 1, bytes: -5 });
    const ahead = row({ at: '2026-09-28T09:00:01.000Z', tasks: 11 }); // a day and a second ahead: a clock that was wrong
    const soon = row({ at: '2026-09-28T09:00:00.000Z', tasks: 13, bytes: 1.5 }); // a day ahead: still counted
    await done(t, old, fresh, bad, odd, older, strange, ahead, soon);
    expect(await ceilingUsed(t.ctx, 'tok')).toEqual({ tasks: 23, bytes: 70 });
    expect((await staleDoneRows(t.ctx)).map((m) => m.id).sort()).toEqual([old.id, bad.id, ahead.id].sort());
  });

  it('[AGENT-30] a step past the ceiling is refused with what it would change and what is left; allowed once, it passes', () => {
    expect(DEFAULT_CEILING).toBe(100); // a token's unless the person sets another
    const refusal = (used: number, step: number, allowed?: number) =>
      ceilingRefusal({
        used: tasksOnly(used),
        step: tasksOnly(step),
        ceiling: 100,
        ...(allowed === undefined ? {} : { allowed: tasksOnly(allowed) }),
      });
    expect(refusal(60, 40)).toBeNull();
    expect(refusal(60, 41)).toEqual({ step: tasksOnly(41), tasks: { remaining: 40 }, bytes: undefined });
    expect(refusal(130, 1)).toEqual({ step: tasksOnly(1), tasks: { remaining: 0 }, bytes: undefined });
    expect(refusal(60, 240, 240)).toBeNull();
    expect(refusal(60, 200, 240)).toBeNull(); // fewer than allowed
    expect(refusal(60, 241, 240)).toMatchObject({ step: tasksOnly(241), tasks: { remaining: 40 } }); // more: asked again
    expect(ceilingText(refusal(60, 41)!, 100)).toBe(
      'This would change 41 tasks; this token can change 40 more this hour (its ceiling is 100).',
    );
  });

  it('[AGENT-30] a step that writes nothing passes past the ceiling: after an allowed call, or a ceiling lowered since', () => {
    expect(ceilingRefusal({ used: tasksOnly(240), step: tasksOnly(0), noTask: true, ceiling: 100 })).toBeNull(); // allowed 240 once
    expect(ceilingRefusal({ used: tasksOnly(60), step: tasksOnly(0), noTask: true, ceiling: 50 })).toBeNull(); // lowered to 50
    expect(ceilingRefusal({ used: tasksOnly(60), step: tasksOnly(1), ceiling: 50 })).toMatchObject({
      tasks: { remaining: 0 },
    });
  });

  it('[AGENT-30] a step that changes no task counts as one, and past the ceiling says so', () => {
    const over = ceilingRefusal({ used: tasksOnly(100), step: tasksOnly(1), noTask: true, ceiling: 100 });
    expect(over).toEqual({ step: tasksOnly(1), tasks: { remaining: 0 }, bytes: undefined, noTask: true });
    expect(ceilingText(over!, 100)).toBe(
      'This changes no task but counts as one; this token can change 0 more this hour (its ceiling is 100).',
    );
    expect(ceilingQuestion('Hermes', { ...over!, label: 'New view' }, 100)).toBe(
      'Hermes wants to make a change that counts as one task (New view); its ceiling is 100 an hour, and 0 are left. Allow this once?',
    );
  });
});

describe('[AGENT-45] the bytes a token adds', () => {
  it('[AGENT-45] the byte limit is 10,000 bytes for each task of the ceiling, within the safe integers', () => {
    expect([byteLimit(DEFAULT_CEILING), byteLimit(1)]).toEqual([1_000_000, 10_000]);
    expect(byteLimit(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('[AGENT-45] each bound is judged on its own; past the bytes alone, the words name the bytes', () => {
    const over = ceilingRefusal({
      used: { tasks: 3, bytes: 700_000 },
      step: { tasks: 1, bytes: 500_000 },
      ceiling: 100,
    });
    expect(over).toEqual({ step: { tasks: 1, bytes: 500_000 }, tasks: undefined, bytes: { remaining: 300_000 } });
    expect(ceilingText(over!, 100)).toBe(
      'This would add 500,000 bytes; this token can add 300,000 more this hour (its byte limit is 1,000,000).',
    );
    expect(ceilingQuestion('Hermes', { ...over!, label: 'Notes of “Plan the offsite”' }, 100)).toBe(
      'Hermes wants to add 500,000 bytes (Notes of “Plan the offsite”); its byte limit is 1,000,000 an hour, and 300,000 are left. Allow this once?',
    );
    expect(
      ceilingRefusal({ used: { tasks: 3, bytes: 500_000 }, step: { tasks: 1, bytes: 500_000 }, ceiling: 100 }),
    ).toBeNull();
  });

  it('[AGENT-45] past both, the words name both, the tasks first', () => {
    const over = ceilingRefusal({
      used: { tasks: 60, bytes: 700_000 },
      step: { tasks: 41, bytes: 500_000 },
      ceiling: 100,
    });
    expect(ceilingText(over!, 100)).toBe(
      'This would change 41 tasks and add 500,000 bytes; this token can change 40 more and add 300,000 more this hour (its ceiling is 100; its byte limit is 1,000,000).',
    );
    expect(ceilingQuestion('Hermes', over!, 100)).toBe(
      'Hermes wants to change 41 tasks and add 500,000 bytes; its ceiling is 100 an hour, and 40 are left; its byte limit is 1,000,000 an hour, and 300,000 are left. Allow this once?',
    );
  });

  it('[AGENT-45] a yes binds the tasks and the bytes counted when asked: more of either is asked about again, fewer passes', () => {
    const allowed = { tasks: 1, bytes: 500_000 }; // a bytes-only question: the step's task bound with it
    const used = { tasks: 3, bytes: 700_000 };
    expect(ceilingRefusal({ used, step: { tasks: 1, bytes: 500_000 }, ceiling: 100, allowed })).toBeNull();
    expect(ceilingRefusal({ used, step: { tasks: 1, bytes: 400_000 }, ceiling: 100, allowed })).toBeNull();
    expect(ceilingRefusal({ used, step: { tasks: 1, bytes: 500_001 }, ceiling: 100, allowed })).toMatchObject({
      bytes: { remaining: 300_000 },
    });
    // a step counting more tasks than allowed but within the ceiling passes on its tasks: only its bytes were asked about
    expect(ceilingRefusal({ used, step: { tasks: 2, bytes: 500_000 }, ceiling: 100, allowed })).toBeNull();
  });
});

describe('[AGENT-28] [AGENT-31] a count as typed (a ceiling, how many steps to undo)', () => {
  it('[AGENT-28] [AGENT-31] is a whole number of 1 or more in digits, spaces around it allowed', () => {
    expect(['1', ' 3 ', '2500', '9007199254740991'].map(typedCount)).toEqual([1, 3, 2500, 9007199254740991]);
    for (const none of ['0x2', '1e1', '2.0', '0', '01', '+2', '-1', '', 'two', '9007199254740992'])
      expect(typedCount(none)).toBeNull();
  });
});

describe('[AGENT-31] a ceiling as typed', () => {
  it('[AGENT-31] is a whole number of 1 or more', () => {
    expect(['1', '100', ' 2500 ', '9007199254740991'].map(typedCeiling)).toEqual([1, 100, 2500, 9007199254740991]);
    for (const bad of ['0', '-1', '1.5', '', '01', 'ten', '1e3', '0x2', '9007199254740992'])
      expect(typedCeiling(bad)).toEqual({ problem: 'A ceiling is a whole number of tasks, 1 or more.' });
  });
});
