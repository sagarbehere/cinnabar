// [UI-58] Settings → Views (ADR 218): every view and every sidebar group as the list's items, the selection (a view or a
// group, [UI-74]), and what the group panel's name field and the new group's field run. Its buttons run their commands.
import {
  builtinSeedOf,
  groupingOf,
  SAVED_VIEWS,
  settingsLayout,
  viewGroupOf,
  viewProblems,
  type CommandId,
  type Schema,
  type View,
} from '@cinnabar/core';
import { viewIcon, viewSummary, type SettingsView, type SettingsViewGroup } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { onGroup, viewTarget, type Target } from '../target';
import { shownItemGone } from './settings-panel';
import type { JobRun, SectionDeps } from '../runner';
import type { AppState } from './app-state';

/** What Settings → Views reads and runs through (`SettingsDeps` gives it). */
export interface ViewsPanelDeps extends SectionDeps {
  state: AppState;
  schema: () => Schema | null;
  /** A view's ⌘ number as shown ([CMD-45]), and a sidebar group's views' ("⌘5–7", [UI-58]). */
  jumpKey: (id: string) => string | undefined;
  jumpRange: (ids: readonly string[]) => string | undefined;
  /** A command run inside the current job (ADR 053): ⌥↑ ⌥↓ act on the item selected at their turn. */
  runNow: JobRun;
  /** [CMD-62] R-521: the commands the registry offers on a target, as the menus ask it (`menus.ts`). */
  commandsOn: (t: Target) => readonly CommandId[];
}

/** [CMD-62] The commands that move a view, or a group, up and down. */
const MOVES = {
  view: { up: 'view.moveUp', down: 'view.moveDown' },
  group: { up: 'group.moveUp', down: 'group.moveDown' },
} as const;

/** [CMD-62] R-521: whether *Move … up* and *down* are offered for an item in Settings' list: the registry's answer, as a menu's. */
function movesOf(d: Pick<ViewsPanelDeps, 'commandsOn'>, target: Target | undefined, kind: keyof typeof MOVES) {
  const on = target ? d.commandsOn(target) : [];
  return { up: on.includes(MOVES[kind].up), down: on.includes(MOVES[kind].down) };
}

/** [UI-58] The list: yours by sidebar group, an empty group too, then Saved views, then the built-in ones, as the sidebar orders them ([CMD-45]). */
export function settingsViewsOf(
  d: Pick<ViewsPanelDeps, 'state' | 'schema' | 'core' | 'jumpKey' | 'jumpRange' | 'commandsOn'>,
) {
  const { state } = d;
  return computed<SettingsViewGroup[]>(() => {
    const s = d.schema();
    if (!s) return [];
    const { builtin, sections } = settingsLayout(state.views, state.groups);
    const groupName = (v: View) => state.groups.find((g) => g.id === viewGroupOf(v, state.groups))?.name ?? SAVED_VIEWS;
    const row = (v: View): SettingsView => ({
      id: v.id,
      name: v.name,
      summary: viewSummary(viewProblems(s, v)[0], v.filter, s.filter, groupingOf(v, s.filter)),
      builtin: v.is_builtin,
      icon: viewIcon(v.icon),
      known: builtinSeedOf(d.core, v.id) !== undefined,
      pinned: v.pinned,
      key: d.jumpKey(v.id),
      ...(v.is_builtin ? {} : { group: groupName(v) }),
      moves: movesOf(d, viewTarget(state.views, v.id, 'settings'), 'view'),
    });
    return [
      ...sections.map((x) => ({
        id: x.group,
        name: x.name,
        views: x.views.map(row),
        jumps: d.jumpRange(x.views.map((v) => v.id)),
        moves:
          x.group === null
            ? { up: false, down: false }
            : movesOf(d, onGroup(state.groups, x.group, 'settings'), 'group'),
      })),
      { id: null, name: 'Built-in', builtin: true, views: builtin.map(row), moves: { up: false, down: false } },
    ];
  });
}

/** [UI-58] [DATA-44] The group fields: the panel's name field, *New sidebar group*'s, and the focus a command asks for. */
function groupFields(d: ViewsPanelDeps, select: (id: string) => void, settle: () => Promise<unknown>) {
  const { state } = d;
  /** Whether the group being made came from *New sidebar group*'s field: only then is it selected (not one the picker made). */
  let fromField = false;
  const field = { field: (problem: string | null) => (state.settings.groupError = problem) };
  const actions = {
    /** [DATA-44] The group panel's name field: Enter renames the group. */
    renameGroup: (id: string, name: string) => {
      const target = onGroup(state.groups, id, 'settings');
      return target && d.runThen('group.rename', { name }, field, target); // none once the group is gone (another device)
    },
    /** [DATA-44] *New sidebar group*'s field: Enter makes the group, which is then selected (`groupCreated`). */
    createGroup: (name: string) => {
      fromField = true;
      return d.runThen('group.create', { name }, { ...field, always: () => (fromField = false) });
    },
    /** [CMD-62] A name field asked for has taken the focus: the request is spent, so a later panel or opening doesn't take it again. */
    groupFocusTaken: () => void (state.settings.groupFocus = { id: null, n: 0 }),
  };
  /** Inside a job: a group just made from the field is selected while Settings → Views shows ([UI-58]). */
  const groupCreated = async (id: string) => {
    if (!fromField || state.screen !== 'settings' || state.settings.section !== 'views') return;
    select(id);
    await settle();
  };
  return { actions, groupCreated };
}

/** [UI-58] Settings → Views: its list, its selection, and the group fields' actions. */
export function viewsPanel(d: ViewsPanelDeps) {
  const { state } = d;
  const settingsViews = settingsViewsOf(d);
  /** [UI-74] The list's items in order: each group, then its views; Saved views is a heading, not an item. */
  const items = () =>
    settingsViews.value.flatMap((g) => [...(g.id === null ? [] : [g.id]), ...g.views.map((v) => v.id)]);
  /** [UI-74] Selects a view or a group: a name refused for the one before is no longer shown (as Settings → Tags'). */
  const select = (id: string | null) => {
    state.settings.selectedViewsItem = id;
    state.settings.groupError = null;
  };
  const cursor = d.listCursor({
    items,
    selected: () => state.settings.selectedViewsItem,
    choose: (id) => {
      select(id);
      shownItemGone(state);
    },
  });
  const { actions: fieldActions, groupCreated } = groupFields(d, select, () => cursor.settle());
  /**
   * [UI-58] ADR 218 decision 4: ⌥↑ ⌥↓ move the selected item, a group among groups or a view in its section, by the commands
   * its buttons run, on it as Settings arranges it; at an end, nothing. It stays selected (its id doesn't change).
   */
  const moveItem = (dir: 'up' | 'down') => d.post(() => moveNow(dir), 'Move the selected view or sidebar group');
  /** Inside a job: the move, on the item selected now (a click queued before the key has selected its item by then). */
  const moveNow = (dir: 'up' | 'down') => {
    const id = state.settings.selectedViewsItem;
    if (id === null) return undefined;
    const group = state.groups.some((g) => g.id === id);
    const target = group ? onGroup(state.groups, id, 'settings') : viewTarget(state.views, id, 'settings');
    const command = MOVES[group ? 'group' : 'view'][dir];
    // at an end the registry doesn't offer it (R-521: its `when` decides, as for the buttons); nothing moves
    if (!target || !d.commandsOn(target).includes(command)) return undefined;
    return d.runNow(command, { target });
  };
  const actions = { ...fieldActions, moveItem };
  /** Settings → Views opened: no name refused yet, and no field asked for unless the opening asks after this. */
  const opened = () => {
    state.settings.groupError = null;
    state.settings.groupFocus = { id: null, n: 0 };
  };
  return { settingsViews, cursor, actions, groupCreated, select, opened };
}
