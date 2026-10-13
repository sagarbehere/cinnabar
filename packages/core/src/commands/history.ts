// Undo and redo ([CMD-15], [CMD-16], [CMD-46]): the undo history's commands.
import type { Add } from './kit';
import type { RunContext } from './registry';
import type { StepResult } from './undo';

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
    run: async (ctx, args?: { version: number }) => {
      if (args && args.version !== ctx.undo.version) return;
      reportKept(ctx, 'undo', await ctx.undo.undo(ctx.core));
    },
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
