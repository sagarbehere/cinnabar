// [CMD-58] A task's repeat (ADR 204 decisions 10 and 13): *Repeat…* (its picker, [UI-102], and the phrase picked or
// typed there), *Skip this one* and *Remove repeat*, each one undo step whose toast says how the series moved ([UI-104]).
import { plural } from '../plural';
import { removeRepeat, setRepeat, skipOccurrence, type RepeatSet } from '../operations/repeats';
import { hasSelection, named, notEditing, ui, type Add } from './kit';
import type { CommandContext } from './registry';
import { undoableSeries } from './undoable';

/** [CMD-58] How many tasks a set wrote (none: each already repeated so). */
const setCount = (set: readonly RepeatSet[]) => set.filter((s) => s.outcome === 'set').length;

export function addRepeatCommands(add: Add): void {
  addSetRepeatCommand(add);
  addSeriesCommands(add);
}

/** [CMD-58] R: *Repeat…*, its picker, and the phrase picked or typed there. */
function addSetRepeatCommand(add: Add): void {
  add({
    id: 'task.setRepeat',
    lingers: true,
    title: 'Repeat…',
    keys: [{ keys: 'R', when: notEditing }],
    // [CMD-58] not on a done task (ADR 204 Q5), nor in the Trash, where R is Restore ([CMD-32])
    when: (ctx: CommandContext) => hasSelection(ctx) && ctx.trash === undefined && ctx.repeatSelected?.anyDone !== true,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).openPicker('repeat');
      const schema = await ctx.schema();
      const step = await undoableSeries(
        ctx,
        async (tx) => ({
          step: 'set' as const,
          typed: args.phrase,
          set: await setRepeat(tx, ctx.core, schema, { ids: ctx.selection, phrase: args.phrase }),
        }),
        () => 'Set repeat',
      );
      // [UI-104] every task already repeats so: nothing written, no step; the toast says so, without Undo
      if (setCount(step.set) === 0) ctx.notify({ type: 'series', ...step });
    },
  });
}

/** [CMD-58] A series moved on or ended: *Skip this one*, *Remove repeat*, and opening a done occurrence's series. */
function addSeriesCommands(add: Add): void {
  add({
    id: 'task.skipOccurrence',
    lingers: true,
    title: 'Skip this one',
    when: (ctx) => hasSelection(ctx) && ctx.repeatSelected?.skippable !== false,
    run: async (ctx) => {
      const label = (skipped: readonly { title: string }[]) => {
        const [only] = skipped;
        return skipped.length === 1 && only
          ? named('Skipped', only.title)
          : `Skipped ${plural(skipped.length, 'task', 'tasks')}`;
      };
      await undoableSeries(
        ctx,
        async (tx) => ({
          step: 'skipped' as const,
          skipped: await skipOccurrence(tx, ctx.core, { ids: ctx.selection }),
        }),
        (s) => label(s.skipped),
      );
    },
  });
  add({
    id: 'task.removeRepeat',
    lingers: true,
    title: 'Remove repeat',
    when: (ctx) => hasSelection(ctx) && ctx.repeatSelected?.anyRepeat !== false,
    run: async (ctx) => {
      const label = (n: number) => (n === 1 ? 'Removed repeat' : `Removed ${plural(n, 'repeat', 'repeats')}`);
      await undoableSeries(
        ctx,
        async (tx) => ({ step: 'removed' as const, removed: await removeRepeat(tx, ctx.core, { ids: ctx.selection }) }),
        (s) => label(s.removed.length),
      );
    },
  });
  add({
    id: 'task.openSeries',
    lingers: false, // it edits nothing
    title: 'Open its series',
    // [UI-103] a done occurrence's live series, opened as the palette opens a task ([CMD-31])
    when: (ctx) => ctx.repeatSelected?.series !== undefined,
    run: async (ctx) => {
      const series = ctx.repeatSelected?.series;
      if (series !== undefined) await ui(ctx).openTask(series);
    },
  });
}
