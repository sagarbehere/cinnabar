// The views' commands ([VIEW-05], [VIEW-16], [VIEW-02], [UI-57], [UI-58]): editing, saving, deleting, resetting and pinning a view.
import { builtinSeedOf, NEW_VIEW, type View } from '../views';
import { createView, deleteView, resetView, restoreBuiltinViews, setViewPinned, updateView } from '../operations/views';
import { onlyWhen, ui, uiCommand, type Add } from './kit';
import { undoable } from './undoable';
import { savedQuickView } from '../quick-filter';

export function addViewCommands(add: Add): void {
  add(onlyWhen((ctx) => ctx.view !== undefined, uiCommand('view.edit', 'Edit view…', undefined, (ctx) => ui(ctx).openViewEditor(ctx.view?.id ?? null))));
  add(uiCommand('view.new', 'New view…', undefined, (ctx) => ui(ctx).openViewEditor(null)));
  // [UI-59] Q75: a command, no key; offered while the bar holds a filter.
  add(onlyWhen((ctx) => ctx.view !== undefined && !!ctx.quick?.applied, uiCommand('view.saveQuickFilter', 'Save as view', undefined, (ctx) => {
    const { view, quick } = ctx;
    if (view && quick?.applied) return ui(ctx).openNewView(savedQuickView(view, { text: quick.text, applied: quick.applied }));
  })));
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
  add({
    id: 'view.delete',
    danger: true,
    title: 'Delete view',
    when: (ctx) => ctx.view !== undefined, // [VIEW-02] built-in ones too
    run: (ctx) => undoable(ctx, 'Delete view', (tx) => deleteView(tx, ctx.core, { id: (ctx.view as View).id })),
  });
  add({
    id: 'view.reset',
    title: 'Reset view to default',
    when: (ctx) => ctx.view !== undefined && builtinSeedOf(ctx.core, ctx.view.id) !== undefined, // [VIEW-02] one this version knows
    run: (ctx) => undoable(ctx, 'Reset view', (tx) => resetView(tx, ctx.core, { id: (ctx.view as View).id })),
  });
  add({
    id: 'view.restoreBuiltins',
    title: 'Restore built-in views',
    // [VIEW-02] Brings back deleted built-in views as the app first made them.
    run: (ctx) => undoable(ctx, 'Restore built-in views', async (tx) => void (await restoreBuiltinViews(tx, ctx.core))),
  });
  // [VIEW-16] Take a view out of the sidebar, or put it back.
  add({
    id: 'view.unpin',
    title: 'Unpin from sidebar',
    when: (ctx) => ctx.view !== undefined && ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Unpin view', (tx) => setViewPinned(tx, ctx.core, { id: (ctx.view as View).id, pinned: false })),
  });
  add({
    id: 'view.pin',
    title: 'Pin to sidebar',
    when: (ctx) => ctx.view !== undefined && !ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Pin view', (tx) => setViewPinned(tx, ctx.core, { id: (ctx.view as View).id, pinned: true })),
  });
}
