// [UI-58] Settings → Views (ADR 218): every view and every sidebar group as the list's items, the selection (a view or a
// group, [UI-74]), and what the group panel's name field and the new group's field run. Its buttons run their commands.
import {
  builtinSeedOf,
  groupingOf,
  movePlace,
  SAVED_VIEWS,
  settingsLayout,
  viewGroupOf,
  viewProblems,
  type Arrangement,
  type Schema,
  type View,
} from '@cinnabar/core';
import { viewSummary, type SettingsView, type SettingsViewGroup } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { onGroup } from '../target';
import { shownItemGone } from './settings-panel';
import type { SectionDeps } from '../runner';
import type { AppState } from './app-state';

/** What Settings → Views reads and runs through (`SettingsDeps` gives it). */
export interface ViewsPanelDeps extends SectionDeps {
  state: AppState;
  schema: () => Schema | null;
  /** A view's ⌘ number as shown ([CMD-45]), and a sidebar group's views' ("⌘5–7", [UI-58]). */
  jumpKey: (id: string) => string | undefined;
  jumpRange: (ids: readonly string[]) => string | undefined;
}

/** [CMD-62] Whether *Move … up* and *down* are offered for an item, in Settings' list. */
const movesOf = (a: Arrangement, item: Parameters<typeof movePlace>[1]) => ({
  up: movePlace(a, item, 'up') !== null,
  down: movePlace(a, item, 'down') !== null,
});

/** [UI-58] Settings → Views: its list, its selection, and the group fields' actions. */
export function viewsPanel(d: ViewsPanelDeps) {
  const { state } = d;
  /** Yours by sidebar group, an empty group too, then Saved views, then the built-in ones, as the sidebar orders them ([CMD-45]). */
  const settingsViews = computed<SettingsViewGroup[]>(() => {
    const s = d.schema();
    if (!s) return [];
    const { builtin, sections } = settingsLayout(state.views, state.groups);
    const arrangement: Arrangement = { in: 'settings', views: state.views, groups: state.groups };
    const groupName = (v: View) => state.groups.find((g) => g.id === viewGroupOf(v, state.groups))?.name ?? SAVED_VIEWS;
    const row = (v: View): SettingsView => ({
      id: v.id,
      name: v.name,
      summary: viewSummary(viewProblems(s, v)[0], v.filter, s.filter, groupingOf(v, s.filter)),
      builtin: v.is_builtin,
      known: builtinSeedOf(d.core, v.id) !== undefined,
      pinned: v.pinned,
      key: d.jumpKey(v.id),
      ...(v.is_builtin ? {} : { group: groupName(v) }),
      moves: movesOf(arrangement, { view: v.id }),
    });
    return [
      ...sections.map((x) => ({
        id: x.group,
        name: x.name,
        views: x.views.map(row),
        jumps: d.jumpRange(x.views.map((v) => v.id)),
        moves: x.group === null ? { up: false, down: false } : movesOf(arrangement, { group: x.group }),
      })),
      { id: null, name: 'Built-in', builtin: true, views: builtin.map(row), moves: { up: false, down: false } },
    ];
  });
  /** [UI-74] The list's items in order: each group, then its views; Saved views is a heading, not an item. */
  const items = () =>
    settingsViews.value.flatMap((g) => [...(g.id === null ? [] : [g.id]), ...g.views.map((v) => v.id)]);
  const cursor = d.listCursor({
    items,
    selected: () => state.settings.selectedViewsItem,
    choose: (id) => {
      state.settings.selectedViewsItem = id;
      shownItemGone(state);
    },
  });

  const field = { field: (problem: string | null) => (state.settings.groupError = problem) };
  const actions = {
    /** [DATA-44] The group panel's name field: Enter renames the group. */
    renameGroup: (id: string, name: string) => {
      const target = onGroup(state.groups, id, 'settings');
      return target && d.runThen('group.rename', { name }, field, target); // none once the group is gone (another device)
    },
    /** [DATA-44] *New sidebar group*'s field: Enter makes the group, which is then selected (`groupCreated`). */
    createGroup: (name: string) => d.runThen('group.create', { name }, field),
    groupErrorReset: () => void (state.settings.groupError = null),
  };
  /** Inside a job: a group just made is selected while Settings → Views shows ([UI-58]), its name field no longer asked for. */
  const groupCreated = async (id: string) => {
    if (state.screen !== 'settings' || state.settings.section !== 'views') return;
    state.settings.selectedViewsItem = id;
    await cursor.settle();
  };
  return { settingsViews, cursor, actions, groupCreated };
}
