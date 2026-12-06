// [CMD-58] A task's repeat (ADR 204 decisions 10 and 13): *Repeat…* (its picker, [UI-102], and the phrase picked or
// typed there), *Skip this one* and *Remove repeat*, each one undo step whose toast says how the series moved ([UI-104]).
import { removeRepeat, setRepeat, skipOccurrence } from '../operations/repeats';
import { hasSelection, notEditing, ui, type Add } from './kit';
import { removedRepeatLabel, SET_REPEAT_LABEL, skippedLabel } from './step-events';
import type { CommandContext } from './registry';
import { undoableSeries } from './undoable';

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
      await undoableSeries(
        ctx,
        async (tx) => ({
          step: 'set' as const,
          typed: args.phrase,
          set: await setRepeat(tx, ctx.core, schema, { ids: ctx.selection, phrase: args.phrase }),
        }),
        () => SET_REPEAT_LABEL,
      ); // [UI-104] every task already repeating so writes nothing, and its toast says so without Undo (`seriesStepEvent`)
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
      await undoableSeries(
        ctx,
        async (tx) => ({
          step: 'skipped' as const,
          skipped: await skipOccurrence(tx, ctx.core, { ids: ctx.selection }),
        }),
        (s) => skippedLabel(s.skipped),
      );
    },
  });
  add({
    id: 'task.removeRepeat',
    lingers: true,
    title: 'Remove repeat',
    when: (ctx) => hasSelection(ctx) && ctx.repeatSelected?.anyRepeat !== false,
    run: async (ctx) => {
      await undoableSeries(
        ctx,
        async (tx) => ({ step: 'removed' as const, removed: await removeRepeat(tx, ctx.core, { ids: ctx.selection }) }),
        (s) => removedRepeatLabel(s.removed.length),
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
