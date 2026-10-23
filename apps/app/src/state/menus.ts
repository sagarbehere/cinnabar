// The right-click menus' items (R-26, ADR 112): each item is a command, shown with its title and its key
// from the registry ([UI-61]); `ContextMenu.vue` draws them and runs the picked command.
import type { BareCommandId, CommandId } from '@cinnabar/core';
import { deleteTasksTitle } from '@cinnabar/core';
import { menuItemFor, type MenuItem } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import type { AppState } from './app-state';

export interface MenuDeps {
  state: AppState;
  /** A command's title as shown, and its key as shown ([UI-61]). */
  titleOf: (id: string) => string;
  keyOf: (id: string) => string | undefined;
  /** The ids of the commands available for the open view, with nothing selected ([UI-57]). */
  viewCommands: () => readonly CommandId[];
}

export function createMenus(d: MenuDeps) {
  /** [UI-50] [UI-57] [UI-63] A menu's item: the command's title, or `label`, and its key. */
  const menuItem = (id: BareCommandId, label?: string, separator = false): MenuItem => menuItemFor(id, d, label, separator);

  /** [UI-50] The task list's menu, for the selection. */
  const contextMenu = computed(() => {
    const n = d.state.selection.length;
    // [UI-50] [CMD-18] ADR 151: Mark processed, beside Move to…
    if (n > 1) return [menuItem('task.moveTo'), menuItem('task.markProcessed'), menuItem('task.delete', deleteTasksTitle(n), true)];
    if (n === 1) return [menuItem('task.newSubtask'), menuItem('task.moveTo'), menuItem('task.markProcessed'), menuItem('task.pinAsView'), menuItem('task.delete', undefined, true)];
    return [];
  });

  /**
   * [UI-57] The sidebar's menu for the open view: the view commands available for it. None while the view
   * editor asks whether to discard its changes (a right-click on another view, [UI-67]): that view isn't open
   * yet, so the menu would act on the one behind the question (OQ-23).
   */
  const viewMenu = computed(() => {
    if (d.state.editor?.leaving) return [];
    const ids = d.viewCommands();
    // arch-exception(command-id-list): the menu's items, in order ([UI-57]): which commands to show, not behaviour keyed by id
    const items = (['view.edit', 'view.reset', 'view.unpin'] as const).filter((id) => ids.includes(id)).map((id) => menuItem(id));
    return ids.includes('view.delete') ? [...items, menuItem('view.delete', undefined, true)] : items;
  });

  /** [UI-84] A task's screen's "⋯" on the phone: New subtask, Move to… (a task or a view, [CMD-11]) and Delete task. */
  const taskScreenMenu = computed(() => [menuItem('task.newSubtask'), menuItem('task.moveTo'), menuItem('task.delete', undefined, true)]);

  /** [UI-63] A Trash row's commands: its buttons' and its right-click menu's ([CMD-32]). */
  // arch-exception(command-id-list): the row's commands, in order ([UI-63]): which commands to show, not behaviour keyed by id
  const trashCommands = computed(() => (['trash.restore', 'trash.purge'] as const).map((id) => menuItem(id)));

  return { contextMenu, viewMenu, taskScreenMenu, trashCommands };
}
