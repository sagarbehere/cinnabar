// [CMD-63] [UI-122] ADR 260: a task made a reminder and back by `B` (decision 13), and a reminder dismissed where a task is
// completed: the same command and write as completing, its words a reminder's (decisions 3, 10, 11).
import { addDays, formatDayDate, parseFilter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { blankTaskRow, newTaskRules } from '../drop-rules';
import { builtinViewId } from '../ids';
import { NOTHING_LOADED } from '../property-for-p';
import { createView } from '../operations/views';
import { setRepeat } from '../operations/repeats';
import { repeatPlan } from '../repeat-plan';
import { repeatRow } from '../repeat-shown';
import { DEFAULT_WORKDAYS } from '../repeat-rule';
import { selectionSummary } from '../selection-summary';
import { subjectOfStored } from '../series-state';
import {
  commandContext,
  createdInView,
  readTask,
  repeatStored,
  runOp,
  storedRows,
  testCore,
  type TestCore,
} from '../testing';
import { readViewList } from '../view-list';
import { getView, seedNewAccount } from '../views';
import type { ArgsOf, ArgsThen, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import { toggledKind } from './kind';
import type { CommandContext, CommandEvent } from './registry';
import { toastFor } from './toasts';
import { toastWordsFor } from './toast-words';

const registry = createDefaultRegistry();
/** An account with the built-in views, today FIXTURE_TODAY (Sun 27 Sep 2026), and a command context on it. */
async function account(): Promise<{ t: TestCore; ctx: CommandContext }> {
  const core = await testCore();
  await seedNewAccount(core.ctx);
  return { t: core, ctx: commandContext(core).ctx };
}
let t: TestCore;
let ctx: CommandContext;
beforeEach(async () => void ({ t, ctx } = await account()));
/** Runs a command on these tasks, as a key or the palette would with them selected. */
const run = <K extends CommandId>(id: K, ...[args, over = {}]: ArgsThen<K, Partial<CommandContext>>) =>
  registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<K>));
const toast = async (events: readonly CommandEvent[]) =>
  toastFor(events, toastWordsFor(t.ctx.clock, await t.schema()))?.message;
const kinds = async (...ids: string[]) => Promise.all(ids.map(async (id) => (await readTask(t, id)).kind));

describe('[CMD-63] B makes a task a reminder and back (ADR 260 decision 13)', () => {
  it('[CMD-63] a reminder when any selected is a task; a task when all are reminders', () => {
    expect([toggledKind(['task']), toggledKind(['task', 'reminder']), toggledKind(['reminder', 'reminder'])]).toEqual([
      'reminder',
      'reminder',
      'task',
    ]);
  });

  it('[CMD-63] [UI-61] in the palette on B with a selection, its title naming both; each run one undo step, in the change words', async () => {
    const a = await t.task({ title: 'Dentist' });
    const b = await t.task({ title: 'School closes early', kind: 'reminder' });
    const c = { ...ctx, selection: [a, b] };
    const offered = registry.forPalette(c).find((x) => x.id === 'task.toggleKind');
    expect(offered && registry.titleOf(offered.id, NOTHING_LOADED)).toBe('Make reminder or task');
    expect(registry.forPalette({ ...ctx, selection: [] }).some((x) => x.id === 'task.toggleKind')).toBe(false);
    expect(registry.get('task.toggleKind')?.keys?.map((k) => k.keys)).toEqual(['B']);
    // a task among them: both become reminders, the one already so left alone
    expect(await toast(await run('task.toggleKind', undefined, { selection: [a, b] }))).toBe('Kind → reminder');
    expect(await kinds(a, b)).toEqual(['reminder', 'reminder']);
    expect(await toast(await run('task.toggleKind', undefined, { selection: [a] }))).toBe('Kind → task');
    expect(await kinds(a, b)).toEqual(['task', 'reminder']);
    expect((await storedRows(t, 'task', { id: a }))[0]?.kind).toBeNull(); // a task's kind is none ([DATA-69])
    await ctx.undo.undo(t.ctx);
    expect(await kinds(a, b)).toEqual(['reminder', 'reminder']);
    expect(await toast(await run('task.toggleKind', undefined, { selection: [a, b] }))).toBe('2 tasks: Kind → task');
  });

  it('[CMD-63] [UI-123] the panes’ Kind rows set one kind; making a task a task changes nothing', async () => {
    const a = await t.task({ title: 'Dentist' });
    await run('task.setKind', { kind: 'reminder' }, { selection: [a] });
    expect(await kinds(a)).toEqual(['reminder']);
    await run('task.setKind', { kind: 'task' }, { selection: [a] });
    expect(await kinds(a)).toEqual(['task']);
    const undoable = ctx.undo.version;
    await run('task.setKind', { kind: 'task' }, { selection: [a] });
    expect(ctx.undo.version).toBe(undoable); // nothing written, no step
  });
});

describe('[UI-122] a reminder is dismissed where a task is completed (ADR 260 decisions 3, 10, 11)', () => {
  it('[UI-122] [CMD-26] X dismisses and undismisses, writing a completion; the palette’s title names both', async () => {
    const dentist = await t.task({ title: 'Dentist', kind: 'reminder' });
    expect(registry.titleOf('task.toggleComplete', NOTHING_LOADED)).toBe('Complete or dismiss / reopen');
    expect(await toast(await run('task.toggleComplete', undefined, { selection: [dentist] }))).toBe(
      'Dismissed “Dentist”',
    );
    expect(await readTask(t, dentist)).toMatchObject({ status: 'done', kind: 'reminder' });
    expect((await readTask(t, dentist)).completed_at).not.toBeNull(); // [DATA-58] a completion, written as one
    expect(await toast(await run('task.toggleComplete', undefined, { selection: [dentist] }))).toBe(
      'Undismissed “Dentist”',
    );
  });

  it('[UI-122] [UI-123] decision 11: all reminders, a reminder’s words; a task among them, a task’s, and the Kind row Mixed', async () => {
    const r = [await t.task({ title: 'A', kind: 'reminder' }), await t.task({ title: 'B', kind: 'reminder' })];
    const task = await t.task({ title: 'C' });
    expect((await selectionSummary(t.ctx, await t.schema(), r)).kind).toBe('reminder');
    expect((await selectionSummary(t.ctx, await t.schema(), [...r, task])).kind).toBe('task');
    // [UI-123] the pane for several: Mixed while they differ
    expect((await selectionSummary(t.ctx, await t.schema(), [...r, task])).kindMixed).toBe(true);
    expect((await selectionSummary(t.ctx, await t.schema(), r)).kindMixed).toBe(false);
    expect(await toast(await run('task.toggleComplete', undefined, { selection: r }))).toBe('Dismissed 2 reminders');
    expect(await toast(await run('task.toggleComplete', undefined, { selection: r }))).toBe('Undismissed 2 reminders');
    expect(await toast(await run('task.toggleComplete', undefined, { selection: [...r, task] }))).toBe(
      'Completed 3 tasks',
    );
  });

  it('[UI-122] [UI-104] [DATA-17] a repeating reminder moves on, leaving its dismissed copy, and says so', async () => {
    const birthday = await t.task({ title: 'Mum’s birthday', do_date: FIXTURE_TODAY, kind: 'reminder' });
    await runOp(t, setRepeat, { ids: [birthday], phrase: 'every year' });
    const next = '2027-09-27';
    expect(await toast(await run('task.toggleComplete', undefined, { selection: [birthday] }))).toBe(
      `Dismissed “Mum’s birthday” · next ${formatDayDate(next, FIXTURE_TODAY)}`,
    );
    expect(await readTask(t, birthday)).toMatchObject({ kind: 'reminder', status: 'open', do_date: next });
  });

  it('[UI-122] the Repeat row, Repeat… and the series’ words speak of dismissing', async () => {
    const birthday = await t.task({ title: 'Mum’s birthday', do_date: FIXTURE_TODAY, kind: 'reminder' });
    await repeatStored(t, birthday, 'FREQ=DAILY;COUNT=2', { done: 0 });
    await run('task.toggleComplete', undefined, { selection: [birthday] });
    const [row] = await storedRows(t, 'task', { id: birthday });
    const s = await t.schema();
    const copies = (await storedRows(t, 'task')).filter((x) => x.repeat_of === birthday);
    const [copy] = copies;
    const decoded = await readTask(t, String(copy?.id));
    const words = { clock: t.ctx.clock, seriesTitle: () => 'Mum’s birthday', picks: false, workdays: s.workdays };
    expect(repeatRow(decoded, words).text).toBe('Dismissed occurrence of “Mum’s birthday”');
    await run('task.toggleComplete', undefined, { selection: [birthday] }); // the last one: done, its repeat kept
    expect(repeatRow(await readTask(t, birthday), words).note).toBe('Ended');
    const plan = repeatPlan(subjectOfStored({ ...row, status: 'done' }), 'every year', {
      clock: t.ctx.clock,
      weekStart: 1,
      workdays: DEFAULT_WORKDAYS,
    });
    expect(plan).toEqual({ ok: false, problem: '“Mum’s birthday” is dismissed: undismiss it to repeat it.' });
  });

  it('[UI-122] decisions 3, 7, 9 (regression guards: a reminder is a task underneath): overdue in Today until dismissed, then in the Logbook', async () => {
    const late = await t.task({ title: 'School closes early', do_date: addDays(FIXTURE_TODAY, -1), kind: 'reminder' });
    const listed = async (which: 'today' | 'logbook') => {
      const list = await readViewList(t.ctx, await t.schema(), await getView(t.ctx, builtinViewId(t.ctx, which)));
      return list.kind === 'list' ? list.outline.items.map((i) => i.id) : [];
    };
    expect(await listed('today')).toContain(late);
    await run('task.toggleComplete', undefined, { selection: [late] });
    expect(await listed('today')).not.toContain(late);
    expect(await listed('logbook')).toContain(late);
  });
});

describe('[UI-122] [DROP-09] a reminder completed or reopened by a drop says so as its completion does (ADR 260 decision 10)', () => {
  it('[UI-122] [DROP-09] onto the Logbook, "Dismissed"; back onto Today, "Undismissed" with its other changes; a task keeps "Status → done"', async () => {
    const dentist = await t.task({ title: 'Dentist', kind: 'reminder', inbox: false });
    const plumber = await t.task({ title: 'Call plumber', inbox: false });
    const logbook = builtinViewId(t.ctx, 'logbook');
    const moved = async (ids: string[], view: string) => toast(await run('task.moveTo', { view }, { selection: ids }));
    expect(await moved([dentist], logbook)).toBe('Dismissed “Dentist”');
    expect(await moved([plumber], logbook)).toBe('Status → done');
    expect(await moved([dentist], builtinViewId(t.ctx, 'today'))).toMatch(/^Undismissed “Dentist” · /);
    const other = await t.task({ title: 'School closes early', kind: 'reminder', inbox: false });
    expect(await moved([other, await t.task({ title: 'Pack', kind: 'reminder', inbox: false })], logbook)).toBe(
      'Dismissed 2 reminders',
    );
    expect(
      await moved(
        [
          await t.task({ title: 'Mixed', kind: 'reminder', inbox: false }),
          await t.task({ title: 'Task', inbox: false }),
        ],
        logbook,
      ),
    ).toBe('2 tasks: Status → done');
  });
});

describe('[UI-122] a step’s words name only the reminders it wrote', () => {
  /** An open reminder and a dismissed one, out of the Inbox. */
  async function pair(): Promise<[string, string]> {
    const open = await t.task({ title: 'Dentist', kind: 'reminder', inbox: false });
    const dismissed = await t.task({ title: 'School closes early', kind: 'reminder', inbox: false, status: 'done' });
    return [open, dismissed];
  }

  it('[UI-122] [CMD-26] X on an open and a dismissed reminder dismisses the open one, and says so of it alone', async () => {
    const [open, dismissed] = await pair();
    expect(await toast(await run('task.toggleComplete', undefined, { selection: [open, dismissed] }))).toBe(
      'Dismissed “Dentist”',
    );
  });

  it('[UI-122] [DROP-09] onto the Logbook, the open one dismissed; onto Today, the dismissed one undismissed, each named alone', async () => {
    const [open, dismissed] = await pair();
    const move = async (view: 'logbook' | 'today') =>
      toast(await run('task.moveTo', { view: builtinViewId(t.ctx, view) }, { selection: [open, dismissed] }));
    expect(await move('logbook')).toBe('Dismissed “Dentist”');
    await run('task.toggleComplete', undefined, { selection: [open] }); // open again: one of the two dismissed
    expect(await move('today')).toMatch(/^Undismissed “School closes early” · /);
  });
});

describe('[FILT-31] [DROP-05] a view filtered by kind makes what it shows (ADR 260 decision 12)', () => {
  it('[FILT-31] [CMD-10] a task added in a Reminders view is a reminder; one in a Tasks view stays a task', async () => {
    const s = await t.schema();
    const view = async (name: string, text: string) => {
      const p = parseFilter(text, s.filter);
      if (!p.ok) throw new Error(p.error.message);
      return getView(t.ctx, await runOp(t, createView, { name, filter: p.filter, pinned: false }));
    };
    const reminders = await view('Reminders', 'open & kind = reminder');
    const made = await createdInView(t, reminders, { title: 'Dentist' });
    expect(made.changes).toEqual([{ field: 'kind', action: 'set', value: 'reminder' }]);
    expect((await readTask(t, made.id)).kind).toBe('reminder');
    const tasks = await view('Tasks', 'open & kind = task');
    const plain = await createdInView(t, tasks, { title: 'Call plumber' });
    expect(plain.changes).toEqual([]); // a new task is a task already: nothing to set
    expect((await readTask(t, plain.id)).kind).toBe('task');
    expect((await storedRows(t, 'task', { id: plain.id }))[0]?.kind ?? null).toBeNull(); // never written as `task`
  });

  it('[FILT-31] [DROP-08] a blank task already matches a view of tasks: its editor infers no rule from the kind', async () => {
    const s = await t.schema();
    for (const text of ['open & kind = task', 'open & kind in [task]', 'open & kind != reminder']) {
      const p = parseFilter(text, s.filter);
      if (!p.ok) throw new Error(p.error.message);
      const v = await getView(t.ctx, await runOp(t, createView, { name: text, filter: p.filter, pinned: false }));
      expect(newTaskRules(s, v, blankTaskRow(t.ctx)), text).toEqual({ inferred: [], alreadyMatches: true });
    }
  });
});
