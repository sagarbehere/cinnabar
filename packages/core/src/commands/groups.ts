// [CMD-62] ADR 218: arranging the sidebar. The sidebar groups' commands (made, renamed, moved, deleted) and a view's place
// (moved up or down in its section, or to a group), each on the group or view its target names, one undo step, named.
import {
  createSidebarGroup,
  deleteSidebarGroup,
  moveSidebarGroup,
  moveView,
  moveViewToGroup,
  renameSidebarGroup,
} from '../operations/views';
import { plural } from '../plural';
import { loadSidebarGroups, loadStoredViews } from '../views';
import { groupViews, movePlace, renamesGroup, SAVED_VIEWS, viewGroupOf, type Arranged } from '../sidebar-order';
import { sidebarDrop } from '../sidebar-drop';
import type { CommandContext } from './registry';
import { ui, viewCommand, type Add } from './kit';
import { undoable } from './undoable';

export function addGroupCommands(add: Add): void {
  addGroupEditCommands(add);
  addGroupMoveCommands(add);
  addViewPlaceCommands(add);
  addSidebarDropCommands(add);
}

/** [CMD-62] "Moved “Garden” to Home": a view's step when it changes section (null: Saved views). */
const movedToText = (view: string, group: string | null, groups: readonly { id: string; name: string }[]): string =>
  `Moved “${view}” to ${group === null ? SAVED_VIEWS : groups.find((g) => g.id === group)?.name}`; // none: the move refuses it

/** [CMD-62] "Deleted sidebar group “Areas” · 3 views moved to Saved views": the step's name, with the views it held. */
const deletedGroupText = (name: string, views: number): string =>
  `Deleted sidebar group “${name}”${views ? ` · ${plural(views, 'view', 'views')} moved to ${SAVED_VIEWS}` : ''}`;

/** [CMD-62] A view's place up or down, or a group's, in the list the person arranges in; null at an end or without one. */
const placeOf = (ctx: CommandContext, item: Arranged, dir: 'up' | 'down') =>
  ctx.arrangement ? movePlace(ctx.arrangement, item, dir) : null;

/** [DATA-44] [DATA-67] A group made (Pin as view's new group, B-39), renamed or deleted. */
function addGroupEditCommands(add: Add): void {
  add({
    id: 'group.create',
    title: 'New sidebar group',
    // [VIEW-05] [DATA-44] B-39: Pin as view's new group is made here, then pinned into by its id; from the palette, its field
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).editSidebarGroup(null);
      const { name } = args;
      let id = '';
      await undoable(ctx, 'New group', async (tx) => void (id = await createSidebarGroup(tx, ctx.core, { name })));
      ctx.notify({ type: 'created', kind: 'group', id });
    },
  });
  add({
    id: 'group.rename',
    title: 'Rename sidebar group…',
    when: (ctx) => ctx.group !== undefined,
    run: async (ctx, args) => {
      const group = ctx.group as NonNullable<CommandContext['group']>; // `when` holds
      if (args === undefined) return ui(ctx).editSidebarGroup(group.id); // [UI-58] its panel's name field
      if (!renamesGroup(args.name, group.name)) return; // the name it has: nothing to write, no step
      await undoable(ctx, `Renamed sidebar group “${group.name}” to “${args.name.trim()}”`, (tx) =>
        renameSidebarGroup(tx, ctx.core, { id: group.id, name: args.name }),
      );
    },
  });
  add({
    id: 'group.delete',
    title: 'Delete sidebar group',
    danger: true,
    when: (ctx) => ctx.group !== undefined,
    run: async (ctx) => {
      const group = ctx.group as NonNullable<CommandContext['group']>;
      const held = groupViews(await loadStoredViews(ctx.core), await loadSidebarGroups(ctx.core), group.id).length;
      await undoable(ctx, deletedGroupText(group.name, held), (tx) =>
        deleteSidebarGroup(tx, ctx.core, { id: group.id }),
      );
    },
  });
}

/** [CMD-62] A group up or down among the groups the person sees. */
function addGroupMoveCommands(add: Add): void {
  for (const dir of ['up', 'down'] as const)
    add({
      id: dir === 'up' ? 'group.moveUp' : 'group.moveDown',
      title: `Move sidebar group ${dir}`,
      when: (ctx) => ctx.group !== undefined && placeOf(ctx, { group: ctx.group.id }, dir) !== null,
      run: async (ctx) => {
        const group = ctx.group as NonNullable<CommandContext['group']>;
        const position = placeOf(ctx, { group: group.id }, dir);
        if (!position) return; // `when` holds
        await undoable(ctx, `Moved sidebar group “${group.name}” ${dir}`, (tx) =>
          moveSidebarGroup(tx, ctx.core, { id: group.id, position }),
        );
      },
    });
}

/** [CMD-62] A view up or down in its section, or to a sidebar group (the picker without one). */
function addViewPlaceCommands(add: Add): void {
  for (const dir of ['up', 'down'] as const)
    add(
      viewCommand({
        id: dir === 'up' ? 'view.moveUp' : 'view.moveDown',
        title: `Move view ${dir}`,
        when: (ctx) => placeOf(ctx, { view: ctx.view.id }, dir) !== null,
        run: async (ctx) => {
          const position = placeOf(ctx, { view: ctx.view.id }, dir);
          if (!position) return; // `when` holds
          await undoable(ctx, `Moved “${ctx.view.name}” ${dir}`, (tx) =>
            moveView(tx, ctx.core, { id: ctx.view.id, position }),
          );
        },
      }),
    );
  add(
    viewCommand({
      id: 'view.moveToGroup',
      title: 'Move view to sidebar group…',
      when: (ctx) => !ctx.view.is_builtin, // [DATA-66] a built-in view is in no group
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).pickSidebarGroup('move');
        const { group } = args;
        const groups = await loadSidebarGroups(ctx.core);
        if (viewGroupOf(ctx.view, groups) === group) return; // the one ticked: nothing to write, no step (as Group by…'s)
        await undoable(ctx, movedToText(ctx.view.name, group, groups), (tx) =>
          moveViewToGroup(tx, ctx.core, { id: ctx.view.id, group }),
        );
      },
    }),
  );
}

/**
 * [UI-115] A view, or a group, dropped in the sidebar: the place `sidebarDrop` decides from the sidebar as the target loaded
 * it, run as [CMD-62]'s moves are and named as they are; a drop that takes nothing or changes nothing records no step.
 */
function addSidebarDropCommands(add: Add): void {
  add(
    viewCommand({
      id: 'view.dropInSidebar',
      title: 'Drop view in the sidebar',
      palette: false, // [CMD-31] dragging: no input the palette can give
      run: async (ctx, { spot }) => {
        const move = ctx.arrangement ? sidebarDrop(ctx.arrangement, { view: ctx.view.id }, spot) : null;
        if (move?.kind === 'view')
          await undoable(ctx, `Moved “${ctx.view.name}” ${move.dir}`, (tx) =>
            moveView(tx, ctx.core, { id: ctx.view.id, position: move.position }),
          );
        else if (move?.kind === 'viewTo')
          await undoable(ctx, movedToText(ctx.view.name, move.group, ctx.arrangement?.groups ?? []), (tx) =>
            moveViewToGroup(tx, ctx.core, { id: ctx.view.id, group: move.group, position: move.position }),
          );
      },
    }),
  );
  add({
    id: 'group.dropInSidebar',
    title: 'Drop sidebar group in the sidebar',
    palette: false,
    when: (ctx) => ctx.group !== undefined,
    run: async (ctx, { spot }) => {
      const group = ctx.group as NonNullable<CommandContext['group']>; // `when` holds
      const move = ctx.arrangement ? sidebarDrop(ctx.arrangement, { group: group.id }, spot) : null;
      if (move?.kind !== 'group') return; // a group's drop moves a group, or nothing
      await undoable(ctx, `Moved sidebar group “${group.name}” ${move.dir}`, (tx) =>
        moveSidebarGroup(tx, ctx.core, { id: group.id, position: move.position }),
      );
    },
  });
}
