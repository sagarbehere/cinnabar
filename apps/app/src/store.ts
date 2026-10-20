// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]).
import {
  createContext, createDefaultRegistry, startAccount, repairToast, type MaintenanceReport,
  maintenance, shortcutSheet,
  UndoStack,
  renameDevice, NOTHING_LOADED,
  type Clock, type Schema, type UiActions,
} from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import {
  SAME_SPOT_PX, LINGER_MS, taskOfKey, listCursor, QUEUE_WATCHDOG_MS, createToasts, windowTimers,
  type ThemePreference,
} from '@cinnabar/ui/logic';
import { computed, readonly, shallowRef } from 'vue';
import { trackChanges } from './changes';
import { showsTags, tagList } from './state/tag-list';
import { dragOver, dragView as drawDrag, endDrag, startDrag, type DragDeps, type DragPoint } from './drag';
import { logRaw, problemReporter } from './errors';
import { createLingering } from './state/linger';
import { closeInnermost } from './escape';
import { takesKeyOn } from './screen-keys';
import { controlRunner } from './controls';
import { createRunner, StuckJobError, type Runner } from './runner';
import { onTrashRow, type Target } from './target';
import { createAppState } from './state/app-state';
import { createMenus } from './state/menus';
import { createSettings } from './state/settings';
import { createLoading } from './state/loading';
import { createSelection } from './state/selection';
import { createEntry } from './state/entry';
import { createPickers } from './state/pickers';
import { createEditor } from './state/editor';
import { createScreens } from './state/screens';
import { createQuickFilter } from './state/quick-filter';
import { createPanes } from './state/panes';
import { createCommands } from './state/commands';
import { createChrome, sidebarJumps } from './state/chrome';
import { createRowEditor } from './state/row-editor';
import type { DataKeeping } from './keep-data';
import type { AppUpdates } from './service-worker';
import { createUpdates } from './state/updates';
import { createKeeping } from './state/keeping';
import { createSync, type SyncAccount, type SyncDeps } from './state/sync';

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  device: string;
  platform: 'mac' | 'other';
  /** The device's theme preference ([UI-02], [UI-22]). */
  theme: { readonly preference: ThemePreference; set: (next: ThemePreference) => Promise<void> };
  /** Saves a file for the user (the JSON export). */
  download?: (name: string, text: string) => void;
  /** [VIEW-02] This device has just created the account: its built-in views are written now, once (ADR 083). */
  newAccount: boolean;
  /** [UI-23] This device's account: its phrase, its relay as opened, and how it syncs and joins (`storage.ts`). */
  account: SyncAccount & { relay: string | null; paused: boolean };
  /** [UI-40] The browser's half of keeping the data (`keep-data.ts`); null in the desktop app, or where nothing lasts. */
  keeping: DataKeeping | null;
  /** [UI-81] The service worker's new versions (`service-worker.ts`); null in the desktop app. */
  updates: AppUpdates | null;
  /** [UI-73] A storage fault the store found itself: a queued job that never settled (ADR 053). Required, so none is dropped. */
  onFault: (fault: StorageFault) => void;
  /** [CMD-28] Whether a text field has the focus (`isTextField`, ADR 102): `editing`, and the countdown's pause ([UI-17]). */
  textFocused: () => boolean;
  /**
   * Waits a test shortens (`devTimings`): how long a task that stops matching stays in place ([UI-17];
   * else LINGER_MS) and how long a click waits for a second ([UI-55], [UI-69]; else DOUBLE_CLICK_MS).
   */
  timings?: { lingerMs?: number; doubleClickMs?: number };
  /** [DATA-03] Calls `newDay` whenever the clock's date changes (`watchToday`, ADR 073); injected, as the store reads no `document` (ADR 112). */
  watchDay: (newDay: () => void) => void;
  /** Dev only: lets an end-to-end test hold the queue (`exposeQueueHold`, ADR 055); injected, as the store reads no `window` (ADR 112). */
  exposeQueue?: (post: (job: () => Promise<void>, name: string) => void) => void;
}

export async function createAppStore(o: AppOptions) {
  const core = createContext({ storage: o.storage, device: o.device, clock: o.clock });
  const registry = createDefaultRegistry();
  const undo = new UndoStack();

  const schema = shallowRef<Schema | null>(null);
  /** The week's first day, as the schema read it in the last refresh: no copy to go stale (R-11, [UI-47]). */
  const weekStartNow = computed(() => { if (!schema.value) throw new Error('The week start was read before the first refresh.'); return schema.value.compile.weekStart; });
  /** A command's title as shown: worked out from what is loaded when it names a property ([PROP-23]). */
  const titleOf = (id: string): string => registry.titleOf(id, schema.value ?? NOTHING_LOADED);
  /** [UI-61] A command's key as shown (tooltips, menus, the palette), from the registry. */
  const keyOf = (id: string): string | undefined => registry.keyOf(id, o.platform);
  const state = createAppState({ collapsed: (await o.localState.get<string[]>('collapsed')) ?? [], today: o.clock.today(), device: o.device, relay: o.account.relay, paused: o.account.paused });

  const view = computed(() => state.views.find((v) => v.id === state.viewId));

  // ---------------------------------------------------------------- the screens in the list's place (`state/screens.ts`)

  const { showScreen, toList, closeScreen, loadTrash, openTrash, openHelp, moveInTrash, trashRows, trashActions } = createScreens({
    state, core, timeZone: o.clock.timeZone, post: (job, name) => post(job, name),
  });

  // ---------------------------------------------------------------- loading (`state/loading.ts`)

  const { justShifted, shownFilter, listRows, navigable, loadOutline, setExpanded, loadRows, rowData, refresh } = createLoading({
    state, core, schema, view, clock: o.clock, localState: o.localState, selectNow: (key, mode) => selectNow(key, mode), pruneLingering: () => pruneLingering(), loadTrash, reloadScreen,
  });

  /** ADR 057: what the open screen shows beyond the list, as a step of the one refresh. */
  async function reloadScreen() {
    if (state.screen === 'editor') editorChange(state.editor?.session.validDraft.value); // ADR 099: a change from elsewhere reaches the preview and the rule check
    if (state.picker) await loadPickerLists(state.picker.kind, state.picker.target);
    if (showsTags(state)) await loadTags(); // R-11
    await settings.reload(); // R-11 [UI-74]
    await sync.reload(); // [UI-23] the empty list's hint
  }
  const tagNames = computed(() => state.tags.map((u) => u.tag));

  // [UI-72] ADR 060: an Undo toast records the undo history's version; it goes once the history moves on.
  const toasts = createToasts({ timers: windowTimers, version: () => undo.version, changed: (t) => (state.toast = t) });
  const showRepairs = (r: MaintenanceReport) => { const text = repairToast(r); if (text) toasts.show(text); }; // [TREE-09] ADR 086: the repairing device says so
  showRepairs(await startAccount(core, { created: o.newAccount })); // ADR 083, ADR 057: seeds only a new account; repairs at start and after each change (`changes`), never in a refresh
  // [UI-73] What a failed command or list load says (ADR 052); never silent.
  const { problemOf, showProblem } = problemReporter({ titleOf, log: logRaw, show: (text) => toasts.show(text) });
  // ADR 053: everything that reads or changes list state runs in one serial queue, so a fast typist's
  // keys apply in order (e.g. switching view, then moving the selection in the new view). A job that
  // throws is toasted; one that never settles is a storage fault ([UI-73]) and the queue moves on.
  const { enqueue, post } = createRunner({
    timeoutMs: QUEUE_WATCHDOG_MS,
    report: (error, job) => (error instanceof StuckJobError ? o.onFault({ kind: 'runtime', detail: error }) : toasts.show(problemOf(error, job))),
  });
  o.exposeQueue?.(post);

  // [SYNC-03] ADR 057: the storage's change signal is the one trigger for a refresh (`changes.ts`).
  const changes = trackChanges({ post, refresh, maintenance: async () => showRepairs(await maintenance(core)) });
  o.storage.onChange(changes.changed);
  o.watchDay(() => post(refresh, 'Show the new day')); // [DATA-03] ADR 073: a new day refreshes everything that depends on it

  // ---------------------------------------------------------------- derived for rendering

  /** ADR 104: whether a command deletes something, for the look of a control that runs it. */
  const dangerOf = (id: string): boolean => registry.dangerOf(id);

  /** [CMD-45] The views as the sidebar shows them, and a view's ⌘1–9 key (`state/chrome.ts`). */
  const { sidebarViews, jumpKey } = sidebarJumps(state, keyOf);

  /** [UI-04] [CMD-45] [VIEW-17] The sidebar, the list's header and the notice above it (`state/chrome.ts`). */
  const { sidebar, viewNotice, countText, header } = createChrome({ state, core, schema, view, sidebarViews, jumpKey, titleOf });

  /** [UI-69] The row editor (`state/row-editor.ts`). */
  const rowEditor = createRowEditor({ state, schema, loadTags: () => loadTags() });

  // ---------------------------------------------------------------- commands

  /** The UI actions a command calls, for its pinned target (ADR 055): none of them reads the live selection. */
  const uiFor = (t: Target): UiActions => ({
    ...paneActions,
    openPalette: () => openPicker('palette', t),
    // [UI-74] the list on screen; a Settings list's move is returned, so the queue waits and reports an error
    moveSelection: (delta, extend) => (state.screen === 'trash' ? moveInTrash(delta) : state.screen === 'settings' ? settings.cursors[state.settings.section]?.(delta) : moveSelection(delta, extend)),
    // [CMD-24] [CMD-28] Esc: the innermost thing open, else the selection (escape.ts)
    closeDetail: () => closeInnermost(state, closeScreen),
    selectAll,
    openQuickFilter,
    setExpanded: (expanded) => (t.active ? setExpanded(taskOfKey(t.active), expanded) : undefined),
    startRename: () => rowEditor.startRename(t.selection[0] ?? null), // [UI-69]
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, property) => openFor(kind, t, property),
    editFilter: () => openViewEditor(state.viewId, { tab: 'text' }), // `/`: the filter as text
    jumpToPinnedView: (n) => leaveEditor(async () => {
      const v = sidebarViews.value.inOrder[n - 1]; // [CMD-45]
      if (v) await openView(v.id);
    }),
    showShortcuts: () => leaveEditor(() => openHelp('keys')), // [UI-60]
    openHelp: (page) => leaveEditor(() => openHelp(page)),
    openTrash: () => leaveEditor(openTrash),
    promptNewTask: (kind) => startEntry(kind, t.selection),
    openViewEditor: (viewId, tab) => openViewEditor(viewId, tab ? { tab } : {}),
    openSettings: (section, focus) => leaveEditor(() => settings.open(section, focus)),
    renameDevice: async (label) => void (state.settings.device = await renameDevice(o.localState, core, label)),
    setTheme: (theme) => o.theme.set(theme), // [CMD-49]
    pickSidebarGroup: () => openPicker('pin-group', t),
    showTag,
    askCompleteSubtasks: (question) => void (state.ask = { ...question, target: t }),
    confirmKeyTakeover: (question) => void (state.settings.keyConfirm = question),
    ...syncUi, // [UI-23] [UI-40]
  });

  const { now, on, context, run, runKey, runNow, runThen, idle, saveRowEdit, answerAsk } = createCommands({
    state, core, registry, undo, schema, view, enqueue, changes, propertyCreated: (id) => settings.propertyCreated(id), toasts, problemOf, download: o.download, textFocused: o.textFocused, ui: uiFor,
    paneShown: () => paneShown(), settingsList: () => settings.cursors[state.settings.section] !== undefined, quickFocus: () => quickFocus(), closeScreen,
    lingering: { lingers: (id, args) => lingers(id, args), matchedInView: () => matchedInView(), lingerIfLeft: (ids) => lingerIfLeft(ids), lingerIfElsewhere: (id, note) => lingerIfElsewhere(id, note) },
    followCreated: (id, entry) => followCreated(id, entry), openView: (id) => openView(id), selectNow: (key, mode) => selectNow(key, mode), loadRows, setExpanded,
  });

  // ---------------------------------------------------------------- selection and view (`state/selection.ts`)

  const { keyFor, selectNow, openTaskNow, select, openRow, onRowContext, selectTasks, moveSelection, selectAll, openView, oneTask, rowsOf, detailTask, selectedRows } = createSelection({
    state, navigable, post, localState: o.localState, loadOutline, stopCountdowns: () => stopCountdowns(),
  });

  // ---------------------------------------------------------------- the side pane ([UI-51], [CMD-50]; `state/panes.ts`)

  const { pane, paneShown, actions: paneActions } = createPanes({ state, schema, clock: o.clock, detailTask, selectedRows });

  // ---------------------------------------------------------------- continuous entry ([CMD-27], [UI-52]; `state/entry.ts`)

  const { entryRow, quickEntry, entry, startEntry, followCreated } = createEntry({
    state, listRows, view, schema, tagNames, weekStart: weekStartNow, keyFor, setExpanded, enqueue, runNow, on, loadTags: () => loadTags(),
  });

  /** [UI-57] A right-click on a sidebar view opens it as a click does ([UI-67] included), and the menu then acts on it (Q50, ADR 127). */
  function onViewContext(id: string) {
    if (id !== state.viewId || state.screen !== 'list') return openFromSidebar(id);
  }

  /** [UI-50] [UI-57] [UI-63] The right-click menus (`state/menus.ts`); the sidebar's acts on the open view, nothing selected. */
  const { contextMenu, viewMenu, trashCommands } = createMenus({
    state, titleOf, keyOf, viewCommands: () => registry.available(context({ ...now(), selection: [] })).map((c) => c.id),
  });

  // ---------------------------------------------------------------- view editor ([UI-20], [UI-21], [UI-67]; `state/editor.ts`)

  const { leaveEditor, openFromSidebar, editorLeave, openViewEditor, saveView, editorChange, chipOptions, editorSession } = createEditor({
    state, core, schema, enqueue, runThen, closeScreen, showScreen, toList, openView, showProblem,
  });

  // ---------------------------------------------------------------- quick filter ([UI-59], [UI-66], ADR 030; `state/quick-filter.ts`)

  const { quick, open: openQuickFilter, focusRequests: quickFocus, showTag } = createQuickFilter({
    state, core, schema, view, enqueue, loadOutline, toList, openView, openViewEditor,
  });

  // ---------------------------------------------------------------- pickers (`state/pickers.ts`)

  const { loadPickerLists, openPicker, openFor, pickerProps, onPick } = createPickers({
    state, core, schema, weekStart: weekStartNow, tagNames, registry, context, titleOf, keyOf, jumpKey, themePreference: () => o.theme.preference,
    loadTags: () => loadTags(), oneTask, rowsOf, enqueue, run, runNow, leaveEditor, closeScreen, openView, loadRows, openTaskNow,
  });

  // ---------------------------------------------------------------- tasks that stop matching ([UI-17], [UI-42]; `state/linger.ts`)

  const lingerMs = o.timings?.lingerMs ?? LINGER_MS; // [UI-17] one definition, in @cinnabar/ui
  const { pruneLingering, lingerIfElsewhere, lingerIfLeft, stopAll: stopCountdowns, lingers, matchedInView, syncLingerTimers } = createLingering({
    state, core, schema, view, registry, shownFilter, loadOutline, sidebarViews, showToast: (m) => toasts.show(m), post, textFocused: o.textFocused, lingerMs,
  });

  // ---------------------------------------------------------------- dragging ([UI-18], [UI-19]): drag.ts

  const drag: DragDeps = {
    state, core, registry, platform: o.platform, schema: () => schema.value, view: () => view.value, listRows: () => listRows.value,
    navigable: () => navigable.value, rowData: () => rowData.value, select,
    run, on,
    selectTasks,
  };
  const dragView = computed(() => drawDrag(drag));

  // ---------------------------------------------------------------- controls

  /** [UI-61] A control's click (ADR 101): its command, on its row when it has one (a list row, or the Trash's). */
  const runControl = controlRunner<Target>({
    run, inTrash: () => state.screen === 'trash', justShifted, sameSpotPx: SAME_SPOT_PX,
    list: { select: (row) => select(row, 'replace'), target: (row) => on([row]) },
    trash: { select: trashActions.select, target: (row) => onTrashRow(now(), row) },
    view: (id) => settings.viewTarget(id), // [UI-58] ADR 104
  });

  // ---------------------------------------------------------------- settings ([UI-22], [PROP-03], [PROP-04])

  /** [UI-65] The one tag list (R-11), and Settings → Tags. */
  const { load: loadTags, move: moveTag, actions: tagActions } = tagList({ core, state, post, run, runThen, listCursor });

  /** [UI-22] [UI-58] [PROP-03] [UI-65] Settings (`state/settings.ts`). */
  const settings = createSettings({
    state, core, schema: () => schema.value, showScreen, post, run, runThen, enqueue, listCursor, openView, openViewEditor, jumpKey,
    runControl: (command, how) => runControl(command, how), tags: { load: loadTags, move: moveTag }, readKeeping: () => keeping.read(),
  });

  /** [UI-23] [UI-40] [UI-81] This device's own: the sync dialog and the empty list's hint, keeping the data in a browser, a new version (`thisDevice`). */
  const { sync, keeping, ui: syncUi } = await thisDevice({ state, core, post, run, runThen, localState: o.localState, account: o.account, keeping: o.keeping, updates: o.updates, toast: (text) => toasts.show(text), openSettings: settings.open });

  /** [UI-60] Help → Keyboard shortcuts. */
  const shortcutGroups = computed(() => shortcutSheet(registry, o.platform, schema.value ?? NOTHING_LOADED));


  await refresh();
  return {
    state: readonly(state), core, schema, view, listRows, rowData, sidebar, header, run, on, runKey, takesKey: (keys: string) => takesKeyOn(registry, state.screen, keys, () => context(now())), idle, loadRows, select, openRow,
    saveRowEdit, pickerProps, contextMenu, onRowContext, viewMenu, onViewContext, weekStart: weekStartNow, quick, countText, pane, entry, entryRow, quickEntry, onPick, runControl, focusMoved: syncLingerTimers, toastHold: toasts.hold,
    // R-19: `state` is read-only outside the store; UI state changes through these and commands. The editors' own objects (core's types) come apart from it.
    showProblem, cursorShown: (on: boolean) => void (state.showCursor = on), endRename: rowEditor.endRename, closePicker: () => void (state.picker = null), editorSession, editOwn: rowEditor.editOwn, justShifted, answerAsk, viewNotice, openFromSidebar, editorLeave, saveView, trashRows, trashCommands, trashActions,
    ...queuedScreens({ enqueue, openViewEditor, closeScreen, openSettings: settings.open, openHelp }), themePreference: computed(() => o.theme.preference), // [UI-22] read from its host, never copied (R-11)
    // Settings: its actions, Settings → Views' rows and highlight, Tags' actions, Properties' list and selection (R-86).
    settings: {
      actions: settings.actions, views: settings.settingsViews, viewActions: settings.viewActions, selectView: settings.selectView, tagActions, keep: keeping.shown,
      editableProperties: settings.editableProperties, selectedPropertyKey: settings.selectedPropertyKey, builtinInherited: settings.builtinInherited,
    },
    sync: { actions: sync.actions, phrase: sync.phrase, accountId: sync.accountId, shown: sync.shown, deviceCode: sync.deviceCode }, // [UI-23] [UI-76] [UI-77] [UI-80]
    chipOptions, shortcutGroups, titleOf, keyOf, dangerOf, lingerMs, doubleClickMs: o.timings?.doubleClickMs, dragView,
    startDrag: (id: string, x: number, y: number) => startDrag(drag, id, x, y),
    dragOver: (x: number, y: number, target: DragPoint) => dragOver(drag, x, y, target),
    endDrag: () => endDrag(drag),
    cancelDrag: () => void (state.drag = null),
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;

/**
 * What is this device's own: [UI-23] the sync dialog (`state/sync.ts`, ADR 139); [UI-40] keeping the data in a browser
 * (`state/keeping.ts`, ADR 148), which *Start syncing* asks for: a joined account's note is taken and the browser read
 * before the first refresh; [UI-81] a new version of the web app (`state/updates.ts`, ADR 147).
 */
async function thisDevice(d: Omit<SyncDeps, 'askToKeep'> & { keeping: DataKeeping | null; updates: AppUpdates | null }) {
  const keeping = createKeeping({ state: d.state, post: d.post, keeping: d.keeping, localState: d.localState });
  await keeping.start();
  const sync = createSync({ ...d, askToKeep: keeping.ask });
  const updates = createUpdates({ state: d.state, post: d.post, updates: d.updates });
  return { sync, keeping, ui: { ...sync.ui, protectData: keeping.ask, ...updates.ui } };
}

/**
 * ADR 127 decision 3 (ADR 053 decision 5): the surface's screen switches and the reads behind them are jobs, so a
 * key queued before a click acts on the screen it was pressed on; inside a job, the modules' own stay direct.
 */
function queuedScreens<E extends unknown[], S extends unknown[], H extends unknown[]>(d: {
  enqueue: Runner['enqueue'];
  openViewEditor: (...a: E) => Promise<void>;
  closeScreen: () => void;
  openSettings: (...a: S) => Promise<void>;
  openHelp: (...a: H) => void;
}) {
  return {
    openViewEditor: (...a: E) => d.enqueue(() => d.openViewEditor(...a), 'Open the view editor'),
    closeScreen: () => d.enqueue(d.closeScreen, 'Close the screen'),
    openSettings: (...a: S) => d.enqueue(() => d.openSettings(...a), 'Open Settings'),
    openHelp: (...a: H) => d.enqueue(() => d.openHelp(...a), 'Open Help'),
  };
}
