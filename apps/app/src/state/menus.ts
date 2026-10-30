// The right-click menus' items (R-26, ADR 112): each item is a command, shown with its title and its key
// from the registry ([UI-61]); `ContextMenu.vue` draws them and runs the picked command.
import type { BareCommandId, CommandId } from '@cinnabar/core';
import { completeVerb, deleteTasksTitle } from '@cinnabar/core';
import { menuItemFor, type MenuItem } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { viewTarget, type Target } from '../target';
import type { AppState } from './app-state';

export interface MenuDeps {
  state: AppState;
  /** A command's title as shown, and its key as shown ([UI-61]). */
  titleOf: (id: string) => string;
  keyOf: (id: string) => string | undefined;
  /** The ids of the commands available for the open view, with nothing selected ([UI-57]). */
  viewCommands: () => readonly CommandId[];
  /** The ids of the commands available for a target ([UI-26]: the row's; [UI-83]: a view pressed). */
  commandsOn: (t: Target) => readonly CommandId[];
  /** What a command would act on now: the selection, the open view. */
  now: () => Target;
  /** Runs a command, queued, on a target (ADR 055). */
  run: (id: BareCommandId, args: undefined, target: Target) => Promise<void>;
  /** [CMD-26] Whether Complete / reopen would reopen what is selected: the bar's label, as the pane's (R-289). */
  allSelectedDone: () => boolean;
}

/**
 * [UI-85] D80: the selection mode's bar, in order: Complete, Move to… and Delete act on the selection and end the mode
 * once they have changed it (R-290: `Target.endsMode`), so nothing stays selected that the list no longer shows; More
 * opens the pane for it and keeps the mode.
 */
// arch-exception(command-id-list): [UI-85] names the bar's four items, their words, and which three end the mode: the spec's own table of these commands, which no command's metadata holds (it is the bar's, not the command's: from a key, none of them ends anything)
const SELECTION_BAR = {
  'task.toggleComplete': { label: completeVerb, ends: true }, // the verb of what it would do, as the pane's (R-289)
  'task.moveTo': { label: () => undefined, ends: true }, // the command's title
  'task.delete': { label: () => 'Delete', ends: true },
  'detail.open': { label: () => 'More', ends: false },
} as const satisfies Record<string, { label: (allDone: boolean) => string | undefined; ends: boolean }>;
/** [UI-85] A command the selection bar runs. */
export type SelectionBarId = keyof typeof SELECTION_BAR;

export function createMenus(d: MenuDeps) {
  /** [UI-50] [UI-57] [UI-63] A menu's item: the command's title, or `label`, and its key. */
  const menuItem = (id: BareCommandId, label?: string, separator = false): MenuItem => menuItemFor(id, d, label, separator);

  /**
   * [UI-26] ADR 173 decision 2: on the phone, a drag's results as commands after *Move to…*: Indent, Outdent, and Move up
   * and Move down in a manual sort, each where the registry offers it, as their keys are: Indent and Outdent whenever a task
   * is selected, as Tab and ⇧Tab, their toast saying when there is nothing to indent under or out of (review F1 of 0972351).
   */
  function phoneMoves(): MenuItem[] {
    if (!d.state.phone) return [];
    const ids = d.commandsOn(d.now());
    // arch-exception(command-id-list): the phone's items, in order ([UI-26]): which commands to show, not behaviour keyed by id
    return (['task.indent', 'task.outdent', 'task.moveUp', 'task.moveDown'] as const).filter((id) => ids.includes(id)).map((id) => menuItem(id));
  }

  /** [UI-50] The task list's menu, for the selection. */
  const contextMenu = computed(() => {
    const n = d.state.selection.length;
    // [UI-50] [CMD-18] ADR 151: Mark processed, beside Move to…
    if (n > 1) return [menuItem('task.moveTo'), ...phoneMoves(), menuItem('task.markProcessed'), menuItem('task.delete', deleteTasksTitle(n), true)];
    if (n === 1) return [menuItem('task.newSubtask'), menuItem('task.moveTo'), ...phoneMoves(), menuItem('task.markProcessed'), menuItem('task.pinAsView'), menuItem('task.delete', undefined, true)];
    return [];
  });

  /** [UI-57] A view's commands among `ids`, in the menus' order: Edit view…, Reset, Unpin, then Delete after a separator. The sidebar's menu and a view's screen's "⋯" (D79). */
  function viewItems(ids: readonly CommandId[]): MenuItem[] {
    // arch-exception(command-id-list): the menu's items, in order ([UI-57]): which commands to show, not behaviour keyed by id
    const items = (['view.edit', 'view.reset', 'view.unpin'] as const).filter((id) => ids.includes(id)).map((id) => menuItem(id));
    return ids.includes('view.delete') ? [...items, menuItem('view.delete', undefined, true)] : items;
  }

  /** A group of a menu's items, set apart from those before it by a separator (when there are any). */
  const after = (before: readonly MenuItem[], group: readonly MenuItem[]): MenuItem[] =>
    [...before, ...group.map((item, i) => (i === 0 && before.length > 0 ? { ...item, separator: true } : item))];

  /** [UI-83] D77: what the sidebar's menu acts on: on the views screen the view pressed (gone: nothing), else the open view (none: the target as it is). */
  const viewMenuTarget = (): Target | null | undefined => (d.state.menuView === null ? null : viewTarget(d.state.views, d.state.menuView));

  /**
   * [UI-57] The sidebar's menu for the open view, or on the phone the view pressed ([UI-83], D77): the view commands available for it. None while the view
   * editor asks whether to discard its changes (a right-click on another view, [UI-67]): that view isn't open
   * yet, so the menu would act on the one behind the question (OQ-23).
   */
  const viewMenu = computed(() => {
    if (d.state.editor?.leaving) return [];
    const pressed = viewMenuTarget();
    if (pressed === undefined) return []; // [UI-83] the view pressed has gone (a sync deleted it): the menu closes
    return viewItems(pressed ? d.commandsOn(pressed) : d.viewCommands());
  });

  /**
   * [UI-24] D79: a view's screen's "⋯" on the phone: Edit view…, Quick filter (the desktop header's two buttons), Undo and
   * Redo, then the view's other commands as the sidebar's menu has them, each where the registry offers it for the open view
   * (Undo and Redo follow the history: `undo-history.ts`).
   */
  const viewScreenMenu = computed(() => {
    const ids = d.viewCommands();
    const view = viewItems(ids);
    const offered = (group: readonly BareCommandId[]) => group.filter((id) => ids.includes(id)).map((id) => menuItem(id));
    // arch-exception(command-id-list): the menu's own items, in order ([UI-24]): which commands to show, not behaviour keyed by id
    const head = [...view.filter((i) => i.id === 'view.edit'), ...offered(['view.quickFilter', 'selection.start'])];
    // arch-exception(command-id-list): the menu's Undo and Redo, in order ([UI-24]): which commands to show, not behaviour keyed by id
    return after(after(head, offered(['edit.undo', 'edit.redo'])), view.filter((i) => i.id !== 'view.edit'));
  });

  /** [UI-85] The selection mode's bar (`SELECTION_BAR`). */
  const selectionBar = computed(() => (Object.keys(SELECTION_BAR) as SelectionBarId[]).map((id) => ({ ...menuItem(id, SELECTION_BAR[id].label(d.allSelectedDone())), id })));
  /** [UI-85] A bar's item, on the selection: one that ends the mode marks its target so (R-290), the picker or question it opens keeping it. */
  const runSelectionBar = (id: SelectionBarId) => d.run(id, undefined, SELECTION_BAR[id].ends ? { ...d.now(), endsMode: true } : d.now());

  /** [UI-84] A task's screen's "⋯" on the phone: New subtask, Move to… (a task or a view, [CMD-11]) and Delete task. */
  const taskScreenMenu = computed(() => [menuItem('task.newSubtask'), menuItem('task.moveTo'), menuItem('task.delete', undefined, true)]);

  /** [UI-63] A Trash row's commands: its buttons' and its right-click menu's ([CMD-32]). */
  // arch-exception(command-id-list): the row's commands, in order ([UI-63]): which commands to show, not behaviour keyed by id
  const trashCommands = computed(() => (['trash.restore', 'trash.purge'] as const).map((id) => menuItem(id)));

  /** [UI-57] [UI-83] D77: a sidebar menu's item, on the view it was opened for; nothing once that view has gone. */
  function runViewMenu(id: BareCommandId) {
    const pressed = viewMenuTarget();
    if (pressed !== undefined) return d.run(id, undefined, pressed ?? d.now());
  }

  return { contextMenu, viewMenu, runViewMenu, taskScreenMenu, viewScreenMenu, selectionBar, runSelectionBar, trashCommands };
}
