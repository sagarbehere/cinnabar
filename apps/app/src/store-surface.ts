// The store as the components see it (`AppStore`): its state read-only, and the actions and views each part offers.
import { shortcutSheet, NOTHING_LOADED, notifyState, notifySwitchOn, notifyWords } from '@cinnabar/core';
import { computed, readonly } from 'vue';
import { dragControls } from './drag';
import { closeScreenAtItsTurn } from './escape';
import type { Runner } from './runner';
import { takesKeyOn } from './screen-keys';
import { innermost } from './state/overlays';
import { shownScreen } from './state/phone-stack';
import type { StoreSections } from './store-connect';
import type { AppOptions } from './store-options';
import type { startStore } from './store-start';

type Started = StoreSections & { typing: Awaited<ReturnType<typeof startStore>> };

/** The list, what it shows and how it is run. */
function listSurface(b: StoreSections) {
  const { state, schema, registry } = b.f;
  const { loading } = b.list;
  const { paneShown } = b.sel.panes;
  const { chrome } = b.menu;
  const { context, now } = b.cmd;
  return {
    state: readonly(state),
    schema: computed(() => schema.value),
    listRows: loading.listRows,
    listPending: loading.listPending,
    rowData: loading.rowData,
    heldIds: loading.heldIds,
    sidebar: chrome.sidebar,
    header: chrome.header,
    run: b.cmd.run,
    runKey: b.cmd.runKey,
    typingAhead: b.cmd.typingAhead,
    takesKey: (keys: string) => takesKeyOn(registry, shownScreen(state, paneShown), keys, () => context(now())),
    shown: computed(() => shownScreen(state, paneShown)),
    /**
     * ADR 233: what a reload would lose: a job queued before or by the hide still waiting (the queue's marks), or anything open
     * over the list (`innermost`), whose form or draft may hold text only in memory.
     */
    reloadGuards: {
      queuedSoFar: b.f.queue.queuedSoFar,
      oldestWaiting: b.f.queue.oldestWaiting,
      somethingOpen: () => innermost(state) !== undefined,
    },
    rowsInView: loading.rowsInView,
    /**
     * [CMD-33] ADR 242: a click on a row (select) or a double-click (open), at `inputAt`, its row picked at `pickedAt` (a
     * click narrowing a selection, after its wait) or now: ignored when aimed at rows that moved meanwhile.
     */
    rowClicked: (row: string, mode: 'replace' | 'extend' | 'toggle', inputAt?: number, pickedAt?: number) =>
      inputAt !== undefined && b.list.loading.ignored('select', inputAt, pickedAt)
        ? undefined
        : b.sel.selection.select(row, mode),
    rowOpened: (row: string, inputAt: number) =>
      b.list.loading.ignored('open', inputAt) ? undefined : b.sel.selection.openRow(row),
  };
}

/** The pickers, the menus, the quick filter, the side pane and the entry row. */
function menuSurface(b: StoreSections) {
  const { menus } = b.menu;
  const { entry } = b.edit;
  return {
    pickerProps: b.pick.pickers.pickerProps,
    repeatBuilder: b.pick.pickers.repeatBuilder,
    contextMenu: menus.contextMenu,
    onRowContext: b.sel.selection.onRowContext,
    rowMenuReady: b.sel.selection.rowMenuReady,
    viewMenu: menus.viewMenu,
    runViewMenu: menus.runViewMenu,
    onGroupContext: menus.onGroupContext, // [UI-114]
    taskScreenMenu: menus.taskScreenMenu,
    viewScreenMenu: menus.viewScreenMenu,
    selectionBar: menus.selectionBar,
    runSelectionBar: menus.runSelectionBar,
    menuShown: b.menu.phone.menuShown,
    onViewContext: b.menu.editor.onViewContext,
    quick: b.pick.quick.quick,
    countText: b.menu.chrome.countText,
    pane: b.sel.panes.pane,
    entry: entry.entry,
    entryRow: entry.entryRow,
    quickEntry: entry.quickEntry,
    onPick: b.pick.pickers.onPick,
    runControl: b.drag.runControl,
    focusMoved: b.sel.lingering.syncLingerTimers,
    toastHold: b.f.toasts.hold,
  };
}

/** R-19: `state` is read-only outside the store; UI state changes through these and commands. The editors' own objects (core's types) come apart from it. */
function editingSurface(b: StoreSections) {
  const { state } = b.f;
  const { rowEditor } = b.edit;
  const { editor } = b.menu;
  const { screens } = b.list;
  return {
    showProblem: b.f.problems.showProblem,
    cursorShown: (on: boolean) => void (state.showCursor = on),
    endRename: rowEditor.endRename,
    closePicker: () => void (state.picker = null),
    editorSession: editor.editorSession,
    editOwn: rowEditor.editOwn,
    answerAsk: b.cmd.answerAsk,
    viewNotice: b.menu.chrome.viewNotice,
    openFromSidebar: editor.openFromSidebar,
    editorLeave: editor.editorLeave,
    saveView: editor.saveView,
    trashRows: screens.trashRows,
    helpPages: screens.helpPages, // [UI-86] what Help's screen lists
    trashCommands: b.menu.menus.trashCommands,
    trashActions: screens.trashActions,
  };
}

/** This device's: its wakes, the synced settings the views follow, notifications, Settings, erasing, sync and the kept text. */
function deviceSurface(o: AppOptions, b: Started) {
  const { state, synced } = b.f;
  const { wakes, reminders } = b.dev;
  const { erase, sync } = b.set;
  return {
    diagnostics: computed(() => wakes.shown()), // [UI-116]
    backgroundWakes: wakes.offered, // [UI-108] iOS's, not the Mac's log alone
    copyWakeLog: wakes.copy,
    pageHiddenForWakes: wakes.hidden,
    weekStart: synced.weekStartNow,
    workdays: synced.workdays,
    timeFormat: synced.timeFormat,
    morningTime: synced.morningTime,
    homeTimeZone: synced.homeTimeZone,
    notifyShown: computed(() =>
      o.notifier
        ? {
            state: notifyState(state.notify.on, state.notify.permission),
            switchOn: notifySwitchOn(state.notify.on, state.notify.permission),
            full: state.notify.full,
            morning: state.notify.morning,
            words: notifyWords(o.notifier.os),
          }
        : null,
    ),
    ...deviceShown(o),
    settings: settingsSurface(b),
    erase: { actions: erase.actions, question: erase.question },
    pageHidden: b.typing.pageHidden,
    recheckNotify: reminders.recheck,
    pageShown: b.typing.pageShown, // [UI-93]; [UI-90] ADR 175, from `page-life`
    phoneTop: b.menu.phone.phoneTop, // [UI-83] ADR 172
    sync: {
      actions: sync.actions,
      phrase: sync.phrase,
      accountId: sync.accountId,
      shown: sync.shown,
      deviceCode: sync.deviceCode,
    }, // [UI-23] [UI-76] [UI-77] [UI-80]
  };
}

/** Settings: its actions, Settings → Views' rows and highlight, Tags' actions, Properties' list and selection (R-86). */
function settingsSurface(b: StoreSections) {
  const { settings } = b.set;
  const { tags } = b.edit;
  return {
    actions: settings.actions,
    views: settings.settingsViews,
    selectViewsItem: settings.selectViewsItem,
    tagActions: { ...tags.actions, select: settings.opensPanel(tags.actions.select) },
    keep: b.dev.keeping.shown,
    editableProperties: settings.editableProperties,
    builtinInherited: settings.builtinInherited,
    builtinChips: settings.builtinChips,
    builtinChipNotes: settings.builtinChipNotes,
  };
}

/** What tests read, the screens switched as jobs, Help's shortcut sheet, how commands and keys are shown, and dragging. */
function restSurface(o: AppOptions, b: StoreSections) {
  const { state, registry, schema, view, undo, queue } = b.f;
  const { openViewEditor } = b.menu.editor;
  const { screens } = b.list;
  return {
    // What only tests read, apart (signature store-testing-in-product; every other member has a reader in the app,
    // `store-surface.test.ts`): the core (the dev hook's reads take its device and clock), the queue's `idle` and a
    // command's target (`on`), a row selected or opened by its unguarded path (the app's rows go through the click guard,
    // [CMD-33]), the open view, the guard itself, the editor opened as a job, and the undo history's version (as a toast's
    // Undo records it, ADR 060).
    testing: {
      core: b.f.core,
      idle: b.cmd.idle,
      on: b.cmd.on,
      select: b.sel.selection.select,
      openRow: b.sel.selection.openRow,
      view,
      ignored: b.list.loading.ignored,
      navigable: b.list.loading.navigable,
      undoVersion: () => undo.version,
      openViewEditor: (...a: Parameters<typeof openViewEditor>) =>
        queue.enqueue(() => openViewEditor(...a), 'Open the view editor'),
    },
    ...queuedScreens({
      enqueue: queue.enqueue,
      closeScreen: () => closeScreenAtItsTurn(state, screens.closeScreen),
      openSettings: b.set.settings.open,
      openHelp: screens.openHelp,
    }),
    chipOptions: b.menu.editor.chipOptions,
    tagNames: b.list.tagNames,
    /** [UI-60] Help → Keyboard shortcuts. */
    shortcutGroups: computed(() => shortcutSheet(registry, o.platform, schema.value ?? NOTHING_LOADED)),
    titleOf: b.f.titleOf,
    keyOf: b.f.keyOf,
    dangerOf: b.f.dangerOf,
    lingerMs: b.sel.lingering.lingerMs,
    doubleClickMs: o.timings?.doubleClickMs,
    dragView: b.drag.dragView,
    ...dragControls(b.drag.drag),
    sidebarDragView: b.drag.sidebarDragView, // [UI-115]
    startSidebarDrag: b.drag.sidebar.startSidebarDrag,
    sidebarDragOver: b.drag.sidebar.sidebarDragOver,
    endSidebarDrag: b.drag.sidebar.endSidebarDrag,
    cancelSidebarDrag: b.drag.sidebar.cancelSidebarDrag,
  };
}

/** The store as the components see it, once it has started. */
export function storeSurface(o: AppOptions, b: Started) {
  return { ...listSurface(b), ...menuSurface(b), ...editingSurface(b), ...deviceSurface(o, b), ...restSurface(o, b) };
}

/** [UI-22] [UI-94] This device's theme and text size, read from their hosts, never copied (R-11). */
function deviceShown(o: Pick<AppOptions, 'theme' | 'textSize'>) {
  return {
    themePreference: computed(() => o.theme.value),
    textSize: computed(() => o.textSize.value),
    textSizeChosen: computed(() => o.textSize.chosen),
  };
}

/**
 * ADR 127 decision 3 (ADR 053 decision 5): the surface's screen switches and the reads behind them are jobs, so a
 * key queued before a click acts on the screen it was pressed on; inside a job, the modules' own stay direct.
 */
function queuedScreens<S extends unknown[], H extends unknown[]>(d: {
  enqueue: Runner['enqueue'];
  closeScreen: () => void;
  openSettings: (...a: S) => Promise<void>;
  openHelp: (...a: H) => Promise<void>;
}) {
  return {
    closeScreen: () => d.enqueue(d.closeScreen, 'Close the screen'),
    openSettings: (...a: S) => d.enqueue(() => d.openSettings(...a), 'Open Settings'),
    openHelp: (...a: H) => d.enqueue(() => d.openHelp(...a), 'Open Help'),
  };
}
