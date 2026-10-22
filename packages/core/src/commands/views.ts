// The views' commands ([VIEW-05], [VIEW-16], [VIEW-02], [UI-57], [UI-58]): editing, saving, deleting, resetting and pinning a view.
import { builtinSeedOf, NEW_VIEW } from '../views';
import { createView, deleteView, resetView, restoreBuiltinViews, setViewPinned, updateView } from '../operations/views';
import { viewCommand, ui, uiCommand, type Add } from './kit';
import { undoable } from './undoable';
import { savedQuickView } from '../quick-filter';

export function addViewCommands(add: Add): void {
  add(viewCommand({ id: 'view.edit', title: 'Edit view…', run: (ctx) => ui(ctx).openViewEditor(ctx.view.id) }));
  add(uiCommand('view.new', 'New view…', undefined, (ctx) => ui(ctx).openViewEditor(null)));
  // [UI-59] Q75: a command, no key; offered while the bar holds a filter.
  add(viewCommand({ id: 'view.saveQuickFilter', title: 'Save as view', when: (ctx) => !!ctx.quick?.applied, run: (ctx) => {
    const { view, quick } = ctx;
    if (quick?.applied) return ui(ctx).openNewView(savedQuickView(view, { text: quick.text, applied: quick.applied }));
  } }));
  // ADR 126: with an id, `view` is what the editor changed (a patch); without, the whole new view.
  add({
    id: 'view.save',
    title: 'Save view',
    palette: false,
    run: async (ctx, args) => {
      const schema = await ctx.schema();
      if (args.id !== undefined) {
        const { id, view } = args;
        return undoable(ctx, 'Edit view', (tx) => updateView(tx, ctx.core, schema, { id, view }));
      }
      const { view } = args;
      let created = '';
      await undoable(ctx, 'New view', async (tx) => void (created = await createView(tx, ctx.core, schema, { ...view, pinned: view.pinned ?? NEW_VIEW.pinned }))); // [VIEW-16] as the editor's switch says, on unless it says otherwise (N3)
      if (created) ctx.notify({ type: 'created', kind: 'view', id: created });
    },
  });
  add(viewCommand({
    id: 'view.delete',
    danger: true,
    title: 'Delete view', // [VIEW-02] built-in ones too
    run: (ctx) => undoable(ctx, 'Delete view', (tx) => deleteView(tx, ctx.core, { id: ctx.view.id })),
  }));
  add(viewCommand({
    id: 'view.reset',
    title: 'Reset view to default',
    when: (ctx) => builtinSeedOf(ctx.core, ctx.view.id) !== undefined, // [VIEW-02] one this version knows
    run: (ctx) => undoable(ctx, 'Reset view', (tx) => resetView(tx, ctx.core, { id: ctx.view.id })),
  }));
  add({
    id: 'view.restoreBuiltins',
    title: 'Restore built-in views',
    // [VIEW-02] Brings back deleted built-in views as the app first made them.
    run: (ctx) => undoable(ctx, 'Restore built-in views', async (tx) => void (await restoreBuiltinViews(tx, ctx.core))),
  });
  // [VIEW-16] Take a view out of the sidebar, or put it back.
  add(viewCommand({
    id: 'view.unpin',
    title: 'Unpin from sidebar',
    when: (ctx) => ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Unpin view', (tx) => setViewPinned(tx, ctx.core, { id: ctx.view.id, pinned: false })),
  }));
  add(viewCommand({
    id: 'view.pin',
    title: 'Pin to sidebar',
    when: (ctx) => !ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Pin view', (tx) => setViewPinned(tx, ctx.core, { id: ctx.view.id, pinned: true })),
  }));
}
