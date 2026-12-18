// [UI-104] [DROP-09] ADR 204 decision 20: completing a recurring task says how its series moved, from the step's outcome,
// whatever completed it (a drop onto the Logbook too: B-133); the words, and the undo stack's handle on a step (decision 22).
import { addDays, formatDayDate } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { builtinViewId } from '../ids';
import { readTask, repeatStored, commandContext, testCore, type TestCore } from '../testing';
import { seedNewAccount } from '../views';
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, CommandEvent } from './registry';
import { toastFor, type ToastWords } from './toasts';
import { UndoStack } from './undo';
import { completedBy, completedText } from './task-words';
import { completeTasks } from '../operations/tasks';
import { inTx } from '../tx';

let t: TestCore;
let ctx: CommandContext;
const registry = createDefaultRegistry();
beforeEach(async () => {
  t = await testCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
  ({ ctx } = commandContext(t));
});
const run = <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) =>
  registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));
const titles = new Map<string, string>();
const words: ToastWords = {
  clock: { today: () => FIXTURE_TODAY },
  titleOf: (id) => titles.get(id),
  valueText: () => undefined,
  nameOf: (f: string) => f,
  keyOf: () => undefined,
};
async function task(title: string, values: Omit<Parameters<TestCore['task']>[0], 'title'> = {}): Promise<string> {
  const id = await t.task({ ...values, title });
  titles.set(id, title);
  return id;
}
const day = (n: number) => formatDayDate(addDays(FIXTURE_TODAY, n), FIXTURE_TODAY); // as `words` shows a date
const toast = (events: readonly CommandEvent[]) => toastFor(events, words)?.message;

describe('the toast of a completed series (ADR 204 decision 20)', () => {
  it('[UI-104] one task: its next date, those passed over, its last, or the date it lacks; with its subtasks', async () => {
    const daily = await task('Water plants', { do_date: FIXTURE_TODAY });
    await repeatStored(t, daily, 'FREQ=DAILY');
    expect(toast(await run('task.toggleComplete', undefined, { selection: [daily] }))).toBe(
      `Completed “Water plants” · next ${day(1)}`,
    );
    const late = await task('Pay rent', { do_date: addDays(FIXTURE_TODAY, -2) });
    await repeatStored(t, late, 'FREQ=DAILY');
    expect(toast(await run('task.toggleComplete', undefined, { selection: [late] }))).toBe(
      `Completed “Pay rent” · next ${day(0)} (1 skipped)`,
    );
    const last = await task('Course', { do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=2', { done: 1 });
    expect(toast(await run('task.toggleComplete', undefined, { selection: [last] }))).toBe(
      'Completed “Course” · that was the last one',
    );
    const inert = await task('Haircut', { due_date: FIXTURE_TODAY });
    await repeatStored(t, inert, 'FREQ=DAILY'); // repeats from the do date, which it hasn't
    expect(toast(await run('task.toggleComplete', undefined, { selection: [inert] }))).toBe(
      'Completed “Haircut” · no do date of its own to repeat from',
    );
    const review = await task('Weekly review', { do_date: FIXTURE_TODAY });
    await repeatStored(t, review, 'FREQ=WEEKLY;WKST=MO;BYDAY=SU');
    await task('Inbox zero', { parentId: review });
    await task('Plan the week', { parentId: review });
    expect(toast(await run('task.toggleComplete', { subtasks: 'all' }, { selection: [review] }))).toBe(
      `Completed “Weekly review” and 2 subtasks · next ${day(7)}`,
    );
  });

  it('[UI-104] several, some repeating: how many, and how many repeat; none repeating: the label as before', async () => {
    const a = await task('A', { do_date: FIXTURE_TODAY });
    const b = await task('B', { do_date: FIXTURE_TODAY });
    const plain = await task('C');
    for (const id of [a, b]) await repeatStored(t, id, 'FREQ=DAILY');
    expect(toast(await run('task.toggleComplete', undefined, { selection: [a, b, plain] }))).toBe(
      'Completed 3 tasks · 2 repeat',
    );
    const d = await task('D');
    const events = await run('task.toggleComplete', undefined, { selection: [d] });
    expect(events.some((e) => e.type === 'series')).toBe(false);
    expect(toast(events)).toBe('Completed “D”');
  });

  it('[UI-104] [DROP-09] a drop onto the Logbook that completes a recurring task says how it moved, not the changes that went to the copy (B-133)', async () => {
    const id = await task('Water plants', { do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    const events = await run('task.moveTo', { view: builtinViewId(t.ctx, 'logbook') }, { selection: [id] });
    expect(toast(events)).toBe(`Completed “Water plants” · next ${day(1)}`);
    expect(await readTask(t, id)).toMatchObject({ status: 'open', do_date: addDays(FIXTURE_TODAY, 1) });
  });
});

describe('one wording for a completion’s label and its toast (R-417)', () => {
  it('[CMD-33] [UI-104] completedBy splits the step by the selection; completedText words it; a series toast starts with the step’s own label', async () => {
    expect(completedText([{ id: 'a' }], 0, () => 'Plan trip', 'task')).toBe('Completed “Plan trip”');
    expect(completedText([{ id: 'a' }], 4, () => 'Plan trip', 'task')).toBe('Completed “Plan trip” and 4 subtasks');
    expect(completedText([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 2, () => 'X', 'task')).toBe('Completed 3 tasks');
    expect(completedText([{ id: 'a' }], 1, () => undefined, 'task')).toBe('Completed a task and 1 subtask');
    const set = {
      forward: [],
      completions: [
        { id: 'p', outcome: 'advanced', next: FIXTURE_TODAY, skipped: 0 },
        { id: 's', outcome: 'copied' },
      ],
    } as unknown as Parameters<typeof completedBy>[0];
    expect(completedBy(set, ['p'])).toEqual({
      asked: [{ id: 'p', outcome: 'advanced', next: FIXTURE_TODAY, skipped: 0 }],
      others: ['s'],
    }); // [CMD-61] by id: the hold draws them checked
    const review = await task('Weekly review', { do_date: FIXTURE_TODAY });
    await repeatStored(t, review, 'FREQ=DAILY');
    await task('Inbox zero', { parentId: review });
    const events = await run('task.toggleComplete', { subtasks: 'all' }, { selection: [review] });
    const label = events.find((e) => e.type === 'undoable');
    expect(label?.type === 'undoable' && toast(events)?.startsWith(`${label.label} · `)).toBe(true); // the toast is the label, then the series
  });
});

describe('a step’s handle on the undo stack (ADR 204 decision 22)', () => {
  it('[CMD-33] the stack keeps a step until it is undone; taking it back reverts it from anywhere in the history, and clears redo', async () => {
    const undo = new UndoStack();
    const later = await task('Later');
    const id = await task('Water plants', { do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    const completed = async (ids: string[]) =>
      inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids })));
    const step = undo.push({ label: 'Completed', set: await completed([id]) });
    undo.push({ label: 'Completed', set: await completed([later]) });
    expect(step && undo.has(step)).toBe(true);
    const version = undo.version;
    await undo.takeBack(t.ctx, step as NonNullable<typeof step>); // under a later step
    expect(await readTask(t, id)).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY, repeat_done: 0 });
    expect(await readTask(t, later)).toMatchObject({ status: 'done' }); // the later step stays
    expect(undo.has(step as NonNullable<typeof step>)).toBe(false);
    expect(undo.version).toBeGreaterThan(version);
    expect(undo.nextUndo).toBe('Completed'); // the later one
    expect(await undo.takeBack(t.ctx, step as NonNullable<typeof step>)).toBeUndefined(); // gone: nothing
  });
});
