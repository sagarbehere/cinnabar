// The right-click menus' items (R-26, ADR 112): each item is a command, shown with its title and its key
// from the registry ([UI-61]); `ContextMenu.vue` draws them and runs the picked command.
import {
  type BareCommandId,
  type CommandId,
  touchFirst,
  completeVerb,
  deleteTasksTitle,
  kindTitle,
  toggledKind,
  offeredOf,
  shownOf,
} from '@cinnabar/core';
import { menuItemFor, type MenuItem } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import type { TaskKind } from '@cinnabar/filter';
import { onGroup, viewTarget, type Target } from '../target';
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
  /** [UI-122] What the selection's words name: the bar's Complete says Dismiss for reminders. */
  selectedKind: () => TaskKind;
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
} as const satisfies Record<string, { label: (allDone: boolean, kind: TaskKind) => string | undefined; ends: boolean }>;
/** [UI-85] A command the selection bar runs. */
type SelectionBarId = keyof typeof SELECTION_BAR;

/** [UI-50] [UI-57] [UI-63] A menu's item: the command's title, or `label`, and its key. */
type ItemOf = (id: BareCommandId, label?: string, separator?: boolean) => MenuItem;

/** [UI-123] [CMD-63] ADR 260 decision 12: *Make reminder* or *Make task*, by what `B` would make of the selection. */
const kindItems = (d: MenuDeps, menuItem: ItemOf): MenuItem[] =>
  offeredOf(d.commandsOn(d.now()), ['task.toggleKind']).map((id) =>
    menuItem(id, kindTitle(toggledKind([d.selectedKind()]))),
  );

/** The task list's menus: the right-click menu, the task screen's "⋯", the selection bar and a Trash row's commands. */
function taskMenus(d: MenuDeps, menuItem: ItemOf) {
  /**
   * [UI-26] ADR 173 decision 2, D96: on the phone and under a finger, where nothing drags, a drag's results as commands after *Move to…*: Indent, Outdent, and Move up
   * and Move down in a manual sort, each where the registry offers it, as their keys are: Indent and Outdent whenever a task
   * is selected, as Tab and ⇧Tab, their toast saying when there is nothing to indent under or out of (review F1 of 0972351).
   */
  function phoneMoves(): MenuItem[] {
    if (!touchFirst(d.state)) return [];
    return offeredOf(d.commandsOn(d.now()), ['task.indent', 'task.outdent', 'task.moveUp', 'task.moveDown']).map((id) =>
      menuItem(id),
    );
  }

  /** [UI-50] [CMD-18] ADR 151, ADR 195: Mark processed, beside Move to…, where the registry offers it (a task in the Inbox). */
  const processed = (): MenuItem[] =>
    offeredOf(d.commandsOn(d.now()), ['task.markProcessed']).map((id) => menuItem(id));
  const kindItem = () => kindItems(d, menuItem);

  /** [UI-50] [CMD-58] A repeat's commands after Move to…, each where the registry offers it. */
  const repeats = (): MenuItem[] =>
    offeredOf(d.commandsOn(d.now()), ['task.setRepeat', 'task.skipOccurrence', 'task.removeRepeat']).map((id) =>
      menuItem(id),
    );
  /** [UI-84] [CMD-58] The task screen's: Skip this one and Remove repeat, where offered (the Repeat row opens the picker). */
  const screenRepeats = (): MenuItem[] =>
    offeredOf(d.commandsOn(d.now()), ['task.skipOccurrence', 'task.removeRepeat']).map((id) => menuItem(id));

  /** [UI-50] The task list's menu, for the selection. */
  const contextMenu = computed(() => {
    const n = d.state.selection.length;
    if (n > 1)
      return [
        menuItem('task.moveTo'),
        ...repeats(),
        ...phoneMoves(),
        ...processed(),
        ...kindItem(),
        menuItem('task.delete', deleteTasksTitle(n), true),
      ];
    if (n === 1)
      return [
        menuItem('task.newSubtask'),
        menuItem('task.moveTo'),
        ...repeats(),
        ...phoneMoves(),
        ...processed(),
        ...kindItem(),
        menuItem('task.copyLink'), // [CMD-64]
        menuItem('task.pinAsView'),
        menuItem('task.delete', undefined, true),
      ];
    return [];
  });

  /** [UI-85] The selection mode's bar (`SELECTION_BAR`). */
  const selectionBar = computed(() =>
    (Object.keys(SELECTION_BAR) as SelectionBarId[]).map((id) => ({
      ...menuItem(id, SELECTION_BAR[id].label(d.allSelectedDone(), d.selectedKind())),
      id,
    })),
  );
  /** [UI-85] A bar's item, on the selection: one that ends the mode marks its target so (R-290), the picker or question it opens keeping it. */
  const runSelectionBar = (id: SelectionBarId) =>
    d.run(id, undefined, SELECTION_BAR[id].ends ? { ...d.now(), endsMode: true } : d.now());

  /** [UI-84] A task's screen's "⋯" on the phone: New subtask, Move to… (a task or a view, [CMD-11]), Skip this one and Remove repeat (while offered, [CMD-58]), Make reminder or task, Copy link ([CMD-64]) and Delete task. */
  const taskScreenMenu = computed(() => [
    menuItem('task.newSubtask'),
    menuItem('task.moveTo'),
    ...screenRepeats(),
    ...kindItem(),
    menuItem('task.copyLink'), // [CMD-64]
    menuItem('task.delete', undefined, true),
  ]);

  /** [UI-63] A Trash row's commands: its buttons' and its right-click menu's ([CMD-32]). */
  // arch-exception(command-id-list): the row's commands, in order ([UI-63]): which commands to show, not behaviour keyed by id
  const trashCommands = computed(() => (['trash.restore', 'trash.purge'] as const).map((id) => menuItem(id)));

  return { contextMenu, taskScreenMenu, selectionBar, runSelectionBar, trashCommands };
}

/** A group of a menu's items, set apart from those before it by a separator (when there are any). */
const after = (before: readonly MenuItem[], group: readonly MenuItem[]): MenuItem[] => [
  ...before,
  ...group.map((item, i) => (i === 0 && before.length > 0 ? { ...item, separator: true } : item)),
];

/** [UI-57] [UI-114] Items always in a menu (`shownOf`), disabled where the registry doesn't offer them now (*Move … up* at the top). */
const shownOrDisabled = (menuItem: ItemOf, shown: readonly { id: BareCommandId; offered: boolean }[]): MenuItem[] =>
  shown.map(({ id, offered }) => ({ ...menuItem(id), ...(offered ? {} : { disabled: true }) }));

/** [UI-114] A sidebar group's heading's menu: opened by a right-click or a long-press on it; its items, run on that group. */
function groupMenus(d: MenuDeps, menuItem: ItemOf) {
  /** Its items: Rename…, Move up, Move down (disabled at the ends), then Delete; none once the group is gone. */
  function menu(id: string): MenuItem[] {
    const target = onGroup(d.state.groups, id, 'sidebar');
    if (!target) return []; // gone (another device deleted it): the menu closes
    const ids = d.commandsOn(target);
    return after(
      [
        ...offeredOf(ids, ['group.rename']).map((c) => menuItem(c)),
        ...shownOrDisabled(menuItem, shownOf(ids, ['group.moveUp', 'group.moveDown'])),
      ],
      offeredOf(ids, ['group.delete']).map((c) => menuItem(c)),
    );
  }
  /** An item picked, on the group pressed; nothing once it is gone. */
  function run(group: string, id: BareCommandId) {
    const target = onGroup(d.state.groups, group, 'sidebar');
    return target ? d.run(id, undefined, target) : undefined;
  }
  /** A right-click or a long-press on the heading: its menu, nothing opened. */
  const onContext = (id: string) => {
    d.state.menuView = null;
    d.state.menuGroup = id;
  };
  return { menu, run, onContext };
}

/** A view's menus: the sidebar's and a view's screen's "⋯". */
function viewMenus(d: MenuDeps, menuItem: ItemOf) {
  const groups = groupMenus(d, menuItem);
  /**
   * [UI-57] A view's commands among `ids` after Edit view… and Change icon…, in the menus' order: Reset, then `moves` (the sidebar's: ADR 218
   * decision 6, never the "⋯"), Unpin, then Delete after a separator. The sidebar's menu and a view's screen's "⋯" (D79).
   */
  function viewChanges(ids: readonly CommandId[], moves: readonly MenuItem[] = []): MenuItem[] {
    return [
      ...offeredOf(ids, ['view.reset']).map((id) => menuItem(id)),
      ...moves,
      ...offeredOf(ids, ['view.unpin']).map((id) => menuItem(id)),
      ...offeredOf(ids, ['view.delete']).map((id) => menuItem(id, undefined, true)),
    ];
  }

  /** [UI-83] D77: what the sidebar's menu acts on: on the views screen the view pressed (gone: nothing), else the open view (none: the target as it is). */
  const viewMenuTarget = (): Target | null | undefined =>
    d.state.menuView === null ? null : viewTarget(d.state.views, d.state.menuView, 'sidebar');

  /**
   * [UI-57] The sidebar's menu for the open view, or on the phone the view pressed ([UI-83], D77): the view commands available for it. None while the view
   * editor asks whether to discard its changes (a right-click on another view, [UI-67]): that view isn't open
   * yet, so the menu would act on the one behind the question (OQ-23).
   */
  const viewMenu = computed(() => {
    if (d.state.menuGroup !== null) return groups.menu(d.state.menuGroup);
    if (d.state.editor?.leaving) return [];
    const pressed = viewMenuTarget();
    if (pressed === undefined) return []; // [UI-83] the view pressed has gone (a sync deleted it): the menu closes
    if (!(pressed ?? d.now()).view) return []; // no view at all: nothing to offer
    const ids = pressed ? d.commandsOn(pressed) : d.viewCommands();
    const moves = [
      ...offeredOf(ids, ['view.moveToGroup']).map((id) => menuItem(id)), // [UI-57] ADR 218 decision 6: your view's
      ...shownOrDisabled(menuItem, shownOf(ids, ['view.moveUp', 'view.moveDown'])), // at the ends of its group: disabled
    ];
    return [...offeredOf(ids, ['view.edit', 'view.setIcon']).map((id) => menuItem(id)), ...viewChanges(ids, moves)]; // [VIEW-01] ADR 228
  });

  /**
   * [UI-24] D79, [UI-04] ADR 188: a view's "⋯", the same on every device: Edit view…, Group by… (ADR 212's amendment, point 11), Change icon… (ADR 228), Quick filter, Select; Collapse all and
   * Expand all; Undo and Redo; then the view's other commands as the sidebar's menu has them, each where the registry offers
   * it for the open view (Undo and Redo follow the history: `undo-history.ts`).
   */
  const viewScreenMenu = computed(() => {
    const ids = d.viewCommands();
    const items = (shown: readonly BareCommandId[]) => shown.map((id) => menuItem(id));
    const first = after(
      items(offeredOf(ids, ['view.edit', 'view.groupBy', 'view.setIcon', 'view.quickFilter', 'selection.start'])),
      items(offeredOf(ids, ['view.collapseAll', 'view.expandAll'])),
    );
    return after(after(first, items(offeredOf(ids, ['edit.undo', 'edit.redo']))), viewChanges(ids));
  });

  /** [UI-57] [UI-83] D77: a sidebar menu's item, on the view it was opened for; nothing once that view has gone. */
  function runViewMenu(id: BareCommandId) {
    if (d.state.menuGroup !== null) return groups.run(d.state.menuGroup, id); // [UI-114] the heading pressed
    const pressed = viewMenuTarget();
    if (pressed !== undefined) return d.run(id, undefined, pressed ?? d.now());
  }

  return { viewMenu, runViewMenu, viewScreenMenu, onGroupContext: groups.onContext };
}

export function createMenus(d: MenuDeps) {
  /** [UI-50] [UI-57] [UI-63] A menu's item: the command's title, or `label`, and its key. */
  const menuItem = (id: BareCommandId, label?: string, separator = false): MenuItem =>
    menuItemFor(id, d, label, separator);
  return { ...taskMenus(d, menuItem), ...viewMenus(d, menuItem) };
}
