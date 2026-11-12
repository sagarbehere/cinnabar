// Undo and redo ([CMD-15], [CMD-16], [CMD-46]), and taking back a held row's step ([CMD-61]): the undo history's commands.
import type { Add } from './kit';
import type { RunContext } from './registry';
import type { StepResult, UndoEntry } from './undo';

/** [CMD-46] Tells the app when an undo or redo kept rows that changed since. */
function reportKept(ctx: RunContext, step: 'undo' | 'redo', result: StepResult | undefined): void {
  if (result?.kept) ctx.notify({ type: 'kept', step, label: result.label, applied: result.applied, ...result.kept });
}

export function addHistoryCommands(add: Add): void {
  add({
    id: 'edit.undo',
    screen: 'stays',
    title: 'Undo',
    keys: [{ keys: 'Mod+Z' }],
    when: (ctx) => ctx.undo.canUndo,
    // [UI-72] A toast's Undo names the history's version it was shown for: nothing, once the history has moved on (ADR 101).
    run: async (ctx, args) => {
      if (args && args.version !== ctx.undo.version) return;
      reportKept(ctx, 'undo', await ctx.undo.undo(ctx.core));
    },
  });
  // [CMD-61] ADR 204 decisions 11 and 25: a held row's checkbox takes back the step it came from, wherever it is in the
  // history, and removes it; no key and not in the palette ([CMD-06]'s stated exception: ⌘Z takes back the latest step)
  add({
    id: 'task.undoCompletion',
    title: 'Undo completion',
    palette: false,
    lingers: false, // its tasks are put back as they were, matching again
    when: (ctx) => ctx.heldStep !== undefined && ctx.undo.has(ctx.heldStep),
    run: async (ctx) => reportKept(ctx, 'undo', await ctx.undo.takeBack(ctx.core, ctx.heldStep as UndoEntry)), // `when` holds it
  });
  add({
    id: 'edit.redo',
    screen: 'stays',
    title: 'Redo',
    keys: [{ keys: 'Shift+Mod+Z' }],
    when: (ctx) => ctx.undo.canRedo,
    run: async (ctx) => reportKept(ctx, 'redo', await ctx.undo.redo(ctx.core)),
  });
}
