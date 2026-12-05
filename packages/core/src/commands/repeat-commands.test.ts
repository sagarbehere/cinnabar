// [CMD-58] [UI-104] The repeat's commands (ADR 204 decisions 10 and 20): when each is offered, its undo label, and the
// toast its step says, from the outcome its operation returns.
import { addDays, builtinName, formatDayDate } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { decodedTasksOf, isLiveTask, queryTasks } from '../query';
import {
  commandContext,
  doneCopyStored,
  liveTasks,
  readTask,
  repeatStored,
  testCore,
  writtenElsewhere,
  type TestCore,
} from '../testing';
import { seedNewAccount } from '../views';
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';
import { repeatSelected } from './repeat-selected';
import { toastFor, type ToastWords } from './toasts';

let t: TestCore;
let ctx: CommandContext;
let calls: string[];
const registry = createDefaultRegistry();
beforeEach(async () => {
  t = await testCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
  ({ ctx, calls } = commandContext(t));
});
const run = <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) =>
  registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));
const words: ToastWords = {
  clock: { today: () => FIXTURE_TODAY },
  titleOf: () => undefined,
  valueText: () => undefined,
  nameOf: (f: string) => builtinName(f), // a built-in field by its name, as the app's words say it
  keyOf: () => undefined,
};
const day = (n: number) => formatDayDate(addDays(FIXTURE_TODAY, n), FIXTURE_TODAY);
const toast = (events: readonly CommandEvent[]) => toastFor(events, words);
const label = (events: readonly CommandEvent[]) => events.find((e) => e.type === 'undoable');

/** The selection's `repeatSelected`, from its rows as the list loads them (`tasks_v`, decoded). */
async function selected(ids: string[], loaded = ids): Promise<Partial<CommandContext>> {
  const schema = await t.schema();
  const rows = new Map((await decodedTasksOf(t.ctx, schema, loaded)).map((r) => [r.id, r]));
  return {
    selection: ids,
    repeatSelected: repeatSelected(
      ids,
      (id) => rows.get(id),
      (id) => isLiveTask(schema, id),
    ),
  };
}
const offered = async (id: CommandId, over: Partial<CommandContext>) =>
  registry.available({ ...ctx, ...over }).some((c) => c.id === id);

describe('when the repeat commands are offered (ADR 204 decision 10)', () => {
  it('[CMD-58] Repeat… (R) on open tasks, not on a done one, nor in the Trash, where R is Restore; with no phrase it opens the picker', async () => {
    const open = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    const done = await t.task({ title: 'Filed', status: 'done' });
    expect(registry.commandForKeys('R', { ...ctx, ...(await selected([open])) })?.id).toBe('task.setRepeat');
    expect(registry.commandForKeys('R', { ...ctx, ...(await selected([open])), editing: true })).toBeUndefined();
    expect(await offered('task.setRepeat', await selected([open, done]))).toBe(false);
    expect(await offered('task.setRepeat', { ...(await selected([open])), trash: { selected: null } })).toBe(false);
    expect(await offered('task.setRepeat', await selected([open, done], [open]))).toBe(true); // the done one not loaded: offered, core refuses it
    await run('task.setRepeat', undefined, await selected([open]));
    expect(calls).toEqual(['picker repeat']);
  });

  it('[CMD-58] Skip this one while every selected task can be skipped; Remove repeat while one repeats; unknown rows offer both', async () => {
    const daily = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, daily, 'FREQ=DAILY');
    const inert = await t.task({ title: 'Haircut', due_date: FIXTURE_TODAY });
    await repeatStored(t, inert, 'FREQ=DAILY'); // repeats from a do date it hasn't
    const plain = await t.task({ title: 'Plain' });
    expect(await offered('task.skipOccurrence', await selected([daily]))).toBe(true);
    expect(await offered('task.skipOccurrence', await selected([daily, inert]))).toBe(false);
    expect(await offered('task.skipOccurrence', await selected([daily, plain]))).toBe(false);
    expect(await offered('task.removeRepeat', await selected([daily, plain]))).toBe(true);
    expect(await offered('task.removeRepeat', await selected([plain]))).toBe(false);
    expect(await offered('task.skipOccurrence', await selected([daily, plain], [daily]))).toBe(true);
    expect(await offered('task.removeRepeat', await selected([plain, daily], [plain]))).toBe(true);
    expect(await offered('task.removeRepeat', { selection: [plain] })).toBe(true); // no list (the agent): offered, refused by core
    await expect(run('task.removeRepeat', undefined, { selection: [plain] })).rejects.toThrow(
      '“Plain” has no repeat to remove.',
    );
    expect(await offered('task.skipOccurrence', { selection: [] })).toBe(false);
  });

  it('[CMD-58] repeatSelected: each answer known as soon as a loaded row settles it, unknown while one it could turn isn’t loaded', () => {
    const rows: Record<string, Record<string, unknown>> = {
      done: { status: 'done', recurrence: null },
      open: { status: 'open', recurrence: null },
    };
    const of = (ids: string[]) =>
      repeatSelected(
        ids,
        (id) => rows[id],
        () => true,
      );
    expect(of(['done', 'gone'])).toEqual({ anyDone: true, anyRepeat: undefined, skippable: false, series: undefined });
    expect(of(['open'])).toEqual({ anyDone: false, anyRepeat: false, skippable: false, series: undefined });
    expect(of(['gone'])).toEqual({ anyDone: undefined, anyRepeat: undefined, skippable: undefined, series: undefined });
  });

  it('[UI-103] [CMD-58] Open its series: offered for one selected done occurrence while its series is live; it opens the series', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await run('task.setRepeat', { phrase: 'every sun' }, await selected([id]));
    await run('task.toggleComplete', undefined, await selected([id]));
    const occurrence = (await queryTasks(t.ctx, await t.schema())).find((r) => r.repeat_of === id);
    if (!occurrence) throw new Error('no done occurrence');
    expect(await offered('task.openSeries', await selected([occurrence.id]))).toBe(true);
    expect(await offered('task.openSeries', await selected([id]))).toBe(false); // the series itself
    expect(await offered('task.openSeries', await selected([occurrence.id, id]))).toBe(false); // one occurrence alone
    await run('task.openSeries', undefined, await selected([occurrence.id]));
    expect(calls).toContain(`open ${id}`);
    await run('task.delete', undefined, await selected([id]));
    expect(await offered('task.openSeries', await selected([occurrence.id]))).toBe(false); // in the Trash: not live
  });
});

describe('the repeat commands’ steps and toasts (ADR 204 decision 20)', () => {
  it('[CMD-58] [UI-104] a phrase set: one undo step, "Set repeat"; the toast names the date it gave, moved or not', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY }); // a Sunday
    const events = await run('task.setRepeat', { phrase: 'every mon' }, { selection: [id] });
    expect(label(events)).toEqual({ type: 'undoable', label: 'Set repeat' });
    expect(toast(events)).toEqual({ message: `Repeats every Mon · Do date → ${day(1)}`, undo: true });
    const sunday = await t.task({ title: 'Call mum', do_date: FIXTURE_TODAY });
    expect(toast(await run('task.setRepeat', { phrase: 'every sun' }, { selection: [sunday] }))?.message).toBe(
      `Repeats every Sun · Do date ${day(0)}`,
    );
    expect(await readTask(t, id)).toMatchObject({ do_date: addDays(FIXTURE_TODAY, 1) });
    const dateless = await t.task({ title: 'Someday' });
    expect(toast(await run('task.setRepeat', { phrase: 'every mon' }, { selection: [dateless] }))?.message).toBe(
      `Repeats every Mon · Do date → ${day(1)}`,
    ); // a date it had none of is given: a change, worded as one
  });

  it('[CMD-58] [UI-104] several: how many repeat, each on its own day when the phrase gives them different rules, how many dates moved, how many already did', async () => {
    const a = await t.task({ title: 'A', do_date: FIXTURE_TODAY });
    const b = await t.task({ title: 'B', do_date: addDays(FIXTURE_TODAY, 1) });
    expect(toast(await run('task.setRepeat', { phrase: 'every mon' }, { selection: [a, b] }))?.message).toBe(
      '2 tasks repeat every Mon · 1 date moved',
    );
    const c = await t.task({ title: 'C', do_date: addDays(FIXTURE_TODAY, 2) });
    const e = await t.task({ title: 'E', do_date: addDays(FIXTURE_TODAY, 4) });
    expect(toast(await run('task.setRepeat', { phrase: 'every  week' }, { selection: [c, e] }))?.message).toBe(
      '2 tasks repeat every week, each on its own day',
    ); // a Tuesday and a Thursday
    const d = await t.task({ title: 'D', do_date: addDays(FIXTURE_TODAY, 3) });
    expect(toast(await run('task.setRepeat', { phrase: 'every mon' }, { selection: [a, d] }))?.message).toBe(
      '2 tasks repeat every Mon · 1 date moved · 1 already did',
    );
  });

  it('[CMD-58] [UI-104] a phrase every task already has writes nothing and records no step: the toast says so, without Undo', async () => {
    const id = await t.task({ title: 'Water plants', do_date: addDays(FIXTURE_TODAY, 1) });
    await run('task.setRepeat', { phrase: 'every mon' }, { selection: [id] });
    const steps = ctx.undo.version;
    const again = await run('task.setRepeat', { phrase: 'every monday' }, { selection: [id] });
    expect(label(again)).toBeUndefined();
    expect(ctx.undo.version).toBe(steps);
    expect(toast(again)).toEqual({ message: 'Already repeats every Mon', undo: false });
    const other = await t.task({ title: 'Other', do_date: addDays(FIXTURE_TODAY, 1) });
    await run('task.setRepeat', { phrase: 'every mon' }, { selection: [other] });
    expect(toast(await run('task.setRepeat', { phrase: 'every mon' }, { selection: [id, other] }))).toEqual({
      message: '2 tasks already repeat every Mon',
      undo: false,
    });
  });

  it('[CMD-58] [UI-104] a skip: "Skipped “Water plants”" and its next date; its last occurrence ends the series; several, how many', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    const events = await run('task.skipOccurrence', undefined, { selection: [id] });
    expect(label(events)).toEqual({ type: 'undoable', label: 'Skipped “Water plants”' });
    expect(toast(events)?.message).toBe(`Skipped “Water plants” · next ${day(1)}`);
    const course = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    await repeatStored(t, course, 'FREQ=DAILY;COUNT=2', { done: 1 });
    expect(toast(await run('task.skipOccurrence', undefined, { selection: [course] }))?.message).toBe(
      '“Course”: that was the last one; it no longer repeats',
    );
    const last = await t.task({ title: 'Last', do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=1');
    const both = await run('task.skipOccurrence', undefined, { selection: [id, last] });
    expect(label(both)).toEqual({ type: 'undoable', label: 'Skipped 2 tasks' });
    expect(toast(both)?.message).toBe('Skipped 2 tasks · 1 no longer repeats');
  });

  it('[UI-104] reopening a done occurrence says its series still repeats, and the series’ date; a plain reopening says what it did', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await run('task.setRepeat', { phrase: 'every sun' }, await selected([id]));
    await run('task.toggleComplete', undefined, await selected([id])); // the series moves on a week, a done copy left behind
    const copy = (await queryTasks(t.ctx, await t.schema())).find((r) => r.repeat_of === id);
    if (!copy) throw new Error('no done occurrence');
    const reopened = await run('task.toggleComplete', undefined, await selected([copy.id]));
    expect(label(reopened)).toEqual({ type: 'undoable', label: 'Reopened “Water plants”' });
    expect(toast(reopened)?.message).toBe(`Reopened “Water plants” · it still repeats · next ${day(7)}`);
    const plain = await t.task({ title: 'Plain', status: 'done' });
    const other = await t.task({ title: 'Other', status: 'done' });
    expect(toast(await run('task.toggleComplete', undefined, await selected([plain])))?.message).toBe(
      'Reopened “Plain”',
    ); // no series: the label alone
    await run('task.toggleComplete', undefined, await selected([copy.id])); // done again
    expect(toast(await run('task.toggleComplete', undefined, await selected([copy.id, other])))?.message).toBe(
      'Reopened 2 tasks · 1 still repeats',
    );
  });

  it('[UI-104] review F1 and F4 of 5edf8a2: a series that has ended no longer repeats: its copy reopened, or it deleted, says only what was done', async () => {
    const id = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    await run('task.setRepeat', { phrase: 'every sun 2 times' }, await selected([id]));
    await run('task.toggleComplete', undefined, await selected([id])); // the first: a copy, the series a week on
    await run('task.toggleComplete', undefined, await selected([id])); // the last: completed as a plain task, its repeat kept
    const copy = (await queryTasks(t.ctx, await t.schema())).find((r) => r.repeat_of === id);
    if (!copy) throw new Error('no done occurrence');
    expect(toast(await run('task.toggleComplete', undefined, await selected([copy.id])))?.message).toBe(
      'Reopened “Course”',
    );
    expect(toast(await run('task.delete', undefined, { selection: [id] }))?.message).toBe('Deleted “Course”');
  });

  it('[UI-104] deleting a task that repeats says it no longer repeats; one that doesn’t, what went', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    const plain = await t.task({ title: 'Plain' });
    expect(toast(await run('task.delete', undefined, { selection: [plain] }))?.message).toBe('Deleted “Plain”');
    const events = await run('task.delete', undefined, { selection: [id] });
    expect(label(events)).toEqual({ type: 'undoable', label: 'Deleted “Water plants”' });
    expect(toast(events)?.message).toBe('Deleted “Water plants” · it no longer repeats');
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    await repeatStored(t, a, 'FREQ=DAILY');
    expect(toast(await run('task.delete', undefined, { selection: [a, b] }))?.message).toBe(
      'Deleted 2 tasks · 1 no longer repeats',
    );
  });

  it('[UI-104] R-426, D140: a repeat that can’t be read names no series, deleted or its occurrence reopened; Remove repeat still removes it', async () => {
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY');
    const copy = await doneCopyStored(t, odd, FIXTURE_TODAY, { values: { title: 'Old copy' } });
    expect(toast(await run('task.toggleComplete', undefined, await selected([copy])))?.message).toBe(
      'Reopened “Old copy”',
    );
    expect(await offered('task.removeRepeat', await selected([odd]))).toBe(true); // it is a stored repeat ([FILT-24])
    expect(toast(await run('task.delete', undefined, { selection: [odd] }))?.message).toBe('Deleted “Old import”');
  });

  it('[CMD-58] [UI-104] a removal: "Removed repeat"; the toast names the task, or how many', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    const plain = await t.task({ title: 'Plain' });
    const events = await run('task.removeRepeat', undefined, { selection: [id, plain] });
    expect(label(events)).toEqual({ type: 'undoable', label: 'Removed repeat' });
    expect(toast(events)?.message).toBe('Removed the repeat of “Water plants”');
    const a = await t.task({ title: 'A', do_date: FIXTURE_TODAY });
    const b = await t.task({ title: 'B', do_date: FIXTURE_TODAY });
    for (const x of [a, b]) await repeatStored(t, x, 'FREQ=DAILY');
    const two = await run('task.removeRepeat', undefined, { selection: [a, b] });
    expect(label(two)).toEqual({ type: 'undoable', label: 'Removed 2 repeats' });
    expect(toast(two)?.message).toBe('Removed 2 repeats');
    expect(await readTask(t, a)).toMatchObject({ recurrence: null });
  });

  it('[CMD-58] a refused set names the task and writes nothing', async () => {
    const done = await t.task({ title: 'Filed', status: 'done' });
    await expect(run('task.setRepeat', { phrase: 'every day' }, { selection: [done] })).rejects.toThrow(
      '“Filed” is done: reopen it to repeat it.',
    );
    expect(ctx.undo.version).toBe(0);
  });
});

describe('[CMD-61] a held row’s step (ADR 204 decisions 8, 22 and 25)', () => {
  /** Completes `id`, a series, and returns its step's `series` event. */
  async function completed(id: string) {
    const series = (await run('task.toggleComplete', undefined, await selected([id]))).find((e) => e.type === 'series');
    if (series?.type !== 'series' || series.step !== 'completed') throw new Error('no series event');
    return series;
  }

  it('[CMD-61] a series completed names its occurrence, its copy and the step’s handle; Undo completion takes back that step wherever it is in the history, while it is there', async () => {
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, water, 'FREQ=DAILY');
    const other = await t.task({ title: 'Call mum' });
    const { asked, handle } = await completed(water);
    const [advanced] = asked;
    expect(advanced).toMatchObject({
      id: water,
      outcome: 'advanced',
      next: addDays(FIXTURE_TODAY, 1),
      occurrence: FIXTURE_TODAY,
    });
    const copy = advanced?.outcome === 'advanced' ? advanced.copy : '';
    expect(await readTask(t, copy)).toMatchObject({ status: 'done', repeat_of: water });
    await run('task.toggleComplete', undefined, await selected([other])); // a later step
    expect(await offered('task.undoCompletion', { selection: [water] })).toBe(false); // no held row
    const held = { selection: [water], heldStep: handle };
    expect(await offered('task.undoCompletion', held)).toBe(true);
    await run('task.undoCompletion', undefined, held);
    expect(await readTask(t, water)).toMatchObject({ do_date: FIXTURE_TODAY, status: 'open' }); // as it was
    expect((await liveTasks(t)).map((x) => x.id)).not.toContain(copy); // its copy's creation taken back
    expect(await readTask(t, other)).toMatchObject({ status: 'done' }); // the later step stays, the latest in the history
    expect([ctx.undo.has(handle), ctx.undo.nextUndo, ctx.undo.canRedo]).toEqual([false, 'Completed “Call mum”', false]);
    expect(await offered('task.undoCompletion', held)).toBe(false); // the step is gone
  });

  it('[CMD-61] [CMD-46] [DATA-60] a series changed since on another device keeps the whole completion, and the step says so', async () => {
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, water, 'FREQ=DAILY');
    const { handle } = await completed(water);
    await writtenElsewhere(t, 'task', water, { do_date: addDays(FIXTURE_TODAY, 5) });
    const events = await run('task.undoCompletion', undefined, { selection: [water], heldStep: handle });
    expect(events).toEqual([expect.objectContaining({ type: 'kept', step: 'undo', applied: false })]); // can't be undone
    expect(await readTask(t, water)).toMatchObject({ do_date: addDays(FIXTURE_TODAY, 5) });
  });
});
