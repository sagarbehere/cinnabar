// The views' commands ([VIEW-05], [VIEW-16], [VIEW-02], [UI-57], [UI-58]): editing, saving, deleting, resetting and pinning a view.
import { builtinSeedOf, NEW_VIEW } from '../views';
import {
  createView,
  deleteView,
  resetView,
  restoreBuiltinViews,
  setViewGrouping,
  setViewIcon,
  setViewPinned,
  updateView,
} from '../operations/views';
import { regroupedText } from '../grouping';
import { sameJson } from '../json';
import { viewCommand, ui, uiCommand, type Add } from './kit';
import { undoable } from './undoable';
import { DELETE_VIEW_LABEL, EDIT_VIEW_LABEL, iconChangedLabel, NEW_VIEW_LABEL, pinnedLabel } from './step-events';
import { savedQuickView } from '../quick-filter';

export function addViewCommands(add: Add): void {
  addViewEditCommands(add);
  addGroupByCommand(add);
  addIconCommand(add);
  addViewResetCommands(add);
  addViewPinCommands(add);
}

/** Editing a view, a new one, the quick filter saved as one, and the editor's save. */
function addViewEditCommands(add: Add): void {
  add(viewCommand({ id: 'view.edit', title: 'Edit view…', run: (ctx) => ui(ctx).openViewEditor(ctx.view.id) }));
  add(uiCommand('view.new', 'New view…', undefined, (ctx) => ui(ctx).openViewEditor(null)));
  // [UI-59] Q75: a command, no key; offered while the bar holds a filter.
  add(
    viewCommand({
      id: 'view.saveQuickFilter',
      title: 'Save as view',
      when: (ctx) => !!ctx.quick?.applied,
      run: (ctx) => {
        const { view, quick } = ctx;
        if (quick?.applied)
          return ui(ctx).openNewView(savedQuickView(view, { text: quick.text, applied: quick.applied }));
      },
    }),
  );
  // ADR 126: with an id, `view` is what the editor changed (a patch); without, the whole new view.
  add({
    id: 'view.save',
    title: 'Save view',
    palette: false,
    run: async (ctx, args) => {
      const schema = await ctx.schema();
      if (args.id !== undefined) {
        const { id, view } = args;
        return undoable(ctx, EDIT_VIEW_LABEL, (tx) => updateView(tx, ctx.core, schema, { id, view }));
      }
      const { view } = args;
      let created = '';
      await undoable(
        ctx,
        NEW_VIEW_LABEL,
        async (tx) =>
          void (created = await createView(tx, ctx.core, schema, { ...view, pinned: view.pinned ?? NEW_VIEW.pinned })),
      ); // [VIEW-16] as the editor's switch says, on unless it says otherwise (N3)
      if (created) ctx.notify({ type: 'created', kind: 'view', id: created });
    },
  });
}

/**
 * [VIEW-01] ADR 228: *Change icon…*: without an icon, the picker of the icons (ui's set, which draws them); with one, it is
 * set at once, one step named with the view; the view's own icon writes nothing.
 */
function addIconCommand(add: Add): void {
  add(
    viewCommand({
      id: 'view.setIcon',
      title: 'Change icon…',
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).openPicker('view-icon');
        if (ctx.view.icon === args.icon) return;
        await undoable(ctx, iconChangedLabel(ctx.view.name), (tx) =>
          setViewIcon(tx, ctx.core, { id: ctx.view.id, icon: args.icon }),
        );
      },
    }),
  );
}

/** [VIEW-02] Deleting a view, resetting a built-in one, and bringing back the built-in views. */
function addViewResetCommands(add: Add): void {
  add(
    viewCommand({
      id: 'view.delete',
      danger: true,
      title: 'Delete view', // [VIEW-02] built-in ones too
      run: (ctx) => undoable(ctx, DELETE_VIEW_LABEL, (tx) => deleteView(tx, ctx.core, { id: ctx.view.id })),
    }),
  );
  add(
    viewCommand({
      id: 'view.reset',
      title: 'Reset view to default',
      when: (ctx) => builtinSeedOf(ctx.core, ctx.view.id) !== undefined, // [VIEW-02] one this version knows
      run: (ctx) => undoable(ctx, 'Reset view', (tx) => resetView(tx, ctx.core, { id: ctx.view.id })),
    }),
  );
  add({
    id: 'view.restoreBuiltins',
    title: 'Restore built-in views',
    // [VIEW-02] Brings back deleted built-in views as the app first made them.
    run: (ctx) => undoable(ctx, 'Restore built-in views', async (tx) => void (await restoreBuiltinViews(tx, ctx.core))),
  });
}

/** [VIEW-16] Take a view out of the sidebar, or put it back. */
function addViewPinCommands(add: Add): void {
  add(
    viewCommand({
      id: 'view.unpin',
      title: 'Unpin from sidebar',
      when: (ctx) => ctx.view.pinned,
      run: (ctx) =>
        undoable(ctx, pinnedLabel(false), (tx) => setViewPinned(tx, ctx.core, { id: ctx.view.id, pinned: false })),
    }),
  );
  add(
    viewCommand({
      id: 'view.pin',
      title: 'Pin to sidebar',
      when: (ctx) => !ctx.view.pinned,
      run: (ctx) =>
        undoable(ctx, pinnedLabel(true), (tx) => setViewPinned(tx, ctx.core, { id: ctx.view.id, pinned: true })),
    }),
  );
}

/**
 * [UI-04] [VIEW-18] ADR 212's amendment, point 11: *Group by…*. The pill's "by …", the palette and "⋯" open its menu; a choice
 * saves the grouping at once, one step named with the view, since a view's grouping syncs to every device.
 */
function addGroupByCommand(add: Add): void {
  add(
    viewCommand({
      id: 'view.groupBy',
      title: 'Group by…',
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).openPicker('group-by');
        const schema = await ctx.schema();
        if (sameJson(ctx.view.group_by, args.group_by)) return; // the one ticked, as stored: nothing to write, no step (review F1 of 81e7c90); one this version can't read is rewritten, so repaired
        await undoable(ctx, regroupedText(ctx.view.name, args.group_by, schema.filter), (tx) =>
          setViewGrouping(tx, ctx.core, schema, { id: ctx.view.id, group_by: args.group_by }),
        );
      },
    }),
  );
}
