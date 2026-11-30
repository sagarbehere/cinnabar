// The store's one seam (ADR 159 decision 2): the UI actions a command calls, and this device's, connected to the
// commands once every module above them is built.
import { renameDevice, type UiActions } from '@cinnabar/core';
import { linkAddress } from '@cinnabar/ui/logic';
import { markRaw } from 'vue';
import { closeInnermost } from './escape';
import { deviceActions, type DeviceSection, type SettingsSection } from './store-device';
import type { DragSection, EntrySection, MenuSection, PickerSection } from './store-editing';
import type { StoreFoundation } from './store-foundation';
import type { CommandSection, ListSection, SelectionSection } from './store-list';
import type { AppOptions } from './store-options';
import type { Target } from './target';

/** Every layer of the store, in the order it is built. */
export interface StoreSections {
  f: StoreFoundation;
  list: ListSection;
  sel: SelectionSection;
  cmd: CommandSection;
  edit: EntrySection;
  menu: MenuSection;
  pick: PickerSection;
  drag: DragSection;
  dev: DeviceSection;
  set: SettingsSection;
}

/** The UI actions a command calls, for its pinned target (ADR 055): what the command acts on comes from `t`; only the list's own moves (`moveSelection`, `selectAll`, Esc) read the live list, at their turn. */
function uiFor(b: StoreSections, o: Pick<AppOptions, 'about'>): (t: Target) => UiActions {
  const { state } = b.f;
  const { screens } = b.list;
  const { selection } = b.sel;
  const { editor } = b.menu;
  const { pickers } = b.pick;
  const { settings, sync, erase } = b.set;
  return (t) => ({
    ...b.sel.panes.actions,
    openPalette: () => pickers.openPicker('palette', t),
    // [UI-74] the list on screen; a Settings list's move is returned, so the queue waits and reports an error
    moveSelection: (delta, extend) =>
      state.screen === 'trash'
        ? screens.moveInTrash(delta)
        : state.screen === 'settings'
          ? settings.cursors[state.settings.section]?.(delta)
          : selection.moveSelection(delta, extend),
    // [CMD-24] [CMD-28] Esc: the innermost thing open, else the selection (escape.ts)
    closeDetail: () => closeInnermost(state, screens.closeScreen),
    selectAll: selection.selectAll,
    startSelecting: selection.startSelecting,
    stopSelecting: selection.stopSelecting, // [CMD-24] [UI-85]
    openQuickFilter: b.pick.quick.open,
    ...b.sel.folding.foldActions(t), // ← →, [CMD-55]
    startRename: () => b.edit.rowEditor.startRename(t.selection[0] ?? null), // [UI-69]
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, property) => pickers.openFor(kind, t, property),
    jumpToPinnedView: (n) =>
      editor.leaveEditor(async () => {
        const v = b.list.jumps.sidebarViews.value.inOrder[n - 1]; // [CMD-45]
        if (v) await selection.openView(v.id);
      }),
    showShortcuts: () => editor.leaveEditor(() => screens.openHelp('keys')), // [UI-60]
    openHelp: () => editor.leaveEditor(() => screens.openHelp()),
    // [UI-117] from About, so no editor is open; the texts loaded first, once, so the page opens whole
    openLicence: async () => {
      if (!state.licenceTexts) state.licenceTexts = markRaw(await o.about.licences());
      screens.openHelpSubpage('licence');
    },
    openOpenSource: async () => {
      if (!state.openSource) state.openSource = markRaw(await o.about.openSource());
      screens.openHelpSubpage('openSource');
    },
    // [UI-117] ADR 235 decision 7: a link the build has, in the browser or mail (About shows only those); a refusal is
    // the command's problem
    openProjectLink: async (link) => {
      const url = linkAddress(o.about.links, link);
      if (url) await o.about.open(url);
    },
    openTrash: () => editor.leaveEditor(screens.openTrash),
    promptNewTask: (kind) => b.edit.entry.startEntry(kind, t.selection),
    ...editor.ui,
    pickSidebarGroup: (purpose) => pickers.openPicker(purpose === 'pin' ? 'pin-group' : 'move-group', t), // [VIEW-05] [CMD-62]
    showTag: b.pick.quick.showTag,
    openTask: b.pick.picked.openPicked, // [UI-103] ADR 239 decision 4: Open its series
    askCompleteSubtasks: (question) => void (state.ask = { ...question, target: t }),
    confirmKeyTakeover: (question) => void (state.settings.keyConfirm = question),
    ...sync.ui, // [UI-23]
    ...erase.ui, // [UI-93]
    ...settings.ui, // [UI-22] [UI-94]
    showViews: b.menu.phone.showViews,
    back: b.menu.phone.goBack, // [UI-83] [UI-87]
  });
}

/** Connects the commands to what lies above them: the UI actions, this device's actions, and the rest of `connect`'s type. */
export function connectAbove(o: AppOptions, b: StoreSections): void {
  const { state, core } = b.f;
  const { settings, sync, erase } = b.set;
  const { keeping, reminders, updates, wakes } = b.dev;
  const device = deviceActions(o, {
    label: async (label) => void (state.settings.device = await renameDevice(o.localState, core, label)),
    sync: sync.device,
    erase: erase.device,
    keep: keeping.ask,
    detailed: wakes.setDetailed, // [UI-113] ADR 232 decision 5
    clearDiagnostics: wakes.clear, // [UI-116]
    notify: reminders,
    updates: updates.device,
  });
  // [UI-87] what a forward reopens: Settings as it opens, on the section it was left on; the Trash and Help as they open
  b.menu.phone.connectReopen((screen, section) =>
    screen === 'settings'
      ? settings.open(section)
      : screen === 'trash'
        ? b.list.screens.openTrash()
        : b.list.screens.openHelp(),
  );
  // [UI-74] ↑ ↓ reach a Settings list; [UI-87] on the phone only on the list's own screen (review F3 of 8e79ece)
  b.cmd.connect({
    ui: uiFor(b, o),
    device,
    propertyCreated: settings.propertyCreated,
    groupCreated: settings.groupCreated,
    settingsList: () =>
      settings.cursors[state.settings.section] !== undefined &&
      (!state.phone || state.settings.phoneScreen === 'section'),
    quickFocus: b.pick.quick.focusRequests,
    followCreated: b.edit.entry.followCreated,
  });
}
