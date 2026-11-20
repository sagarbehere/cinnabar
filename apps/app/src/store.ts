// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]).
import { createContext, createDefaultRegistry, seedNewAccount, repairToast, type MaintenanceReport, maintenance, shortcutSheet, renameDevice, NOTHING_LOADED, DEVICE_LABEL, readFolds, readLocal, type Clock, type CommandId, type Schema, type DeviceActions, type UiActions, type KeyPlatform, DEFAULT_TIME_FORMAT, notifyState, notifySwitchOn, notifyWords, instantMs, type TimeFormat } from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import { StorageWriteError, type LocalState, type StorageFault } from '@cinnabar/storage/adapter';
import {
  SAME_SPOT_PX, taskShown, listCursor, BUSY_AFTER_MS, BUSY_LONG_MS, createToasts, windowTimers, keyOfFor, formatStatusTime,
  type DeviceValue, type ThemePreference,
} from '@cinnabar/ui/logic';
import { computed, readonly, shallowRef, type ShallowRef } from 'vue';
import { trackChanges, type ChangeTracker } from './changes';
import { tagList } from './state/tag-list';
import { TrackedUndoStack } from './state/undo-history';
import { dragControls, dragView as drawDrag, type DragDeps } from './drag';
import { logRaw, problemReporter } from './errors';
import { createLingering } from './state/linger';
import { closeInnermost, closeScreenAtItsTurn } from './escape';
import { takesKeyOn } from './screen-keys';
import { controlRunner } from './controls';
import { createTyping, type TypingDeps } from './state/typing';
import { createRunner, type AroundJob, type Runner, type SectionDeps } from './runner';
import { onTrashRow, viewTarget, type Target } from './target';
import { createAppState, type AppState } from './state/app-state';
import { createMenus } from './state/menus';
import { createSettings } from './state/settings';
import { createLoading } from './state/loading';
import { createSelection } from './state/selection';
import { createFolding } from './state/folding';
import { createEntry } from './state/entry';
import { createPickers } from './state/pickers';
import { createEditor } from './state/editor';
import { createScreens } from './state/screens';
import { createQuickFilter } from './state/quick-filter';
import { createPanes } from './state/panes';
import { createCommands, type CommandDeps } from './state/commands';
import { createChrome, sidebarJumps } from './state/chrome';
import { createRowEditor } from './state/row-editor';
import type { DataKeeping } from './keep-data';
import type { AppUpdates } from './service-worker';
import type { Saved } from './download';
import { createUpdates } from './state/updates';
import { createKeeping } from './state/keeping';
import { createReminders } from './state/reminders';
import { createWakes, type WakesDeps } from './state/wakes';
import type { WakeShell } from './tauri-wakes';
import type { Notifier } from './notifier';
import { createSync, type SyncAccount } from './state/sync';
import { createErase } from './state/erase';
import type { HistoryHost } from './state/phone-history';
import { createPhoneStack, shownScreen } from './state/phone-stack';
import type { Arrangement, Pointer } from './arrangement';

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  device: string;
  platform: KeyPlatform;
  /** The device's theme preference ([UI-02], [UI-22]), applied on the root (`startTheme`). */
  theme: DeviceValue<ThemePreference>;
  /** [UI-94] The device's text size, applied on the root (`startTextSize`). */
  textSize: DeviceValue<number>;
  /** Saves a file for the user (the JSON export). */
  download?: (name: string, text: string) => Promise<Saved>;
  /** [VIEW-02] This device has just created the account: its built-in views are written now, once (ADR 083). */
  newAccount: boolean;
  /** [UI-23] This device's account: its phrase, its relay as opened, and how it syncs and joins (`storage.ts`). */
  account: SyncAccount & { relay: string | null; paused: boolean };
  /** [UI-40] The browser's half of keeping the data (`keep-data.ts`); null in a native app (the host's `keeping`), or where nothing lasts. */
  keeping: DataKeeping | null;
  /** [UI-106] [UI-108] The OS's half of reminders (`notifier.ts`): the shell's, where the host offers one; null in a browser ([UI-107]). */
  notifier: Notifier | null;
  /** [UI-108] [UI-113] ADR 208: iOS's background wakes, through the shell; null elsewhere. */
  wakes: WakeShell | null;
  /** [UI-81] The service worker's new versions (`service-worker.ts`); null in a native app (the host's `updates`). */
  updates: AppUpdates | null;
  /** [UI-73] A write storage reported failed (`StorageWriteError`, Q72): the banner. Required, so none is dropped (R-340). */
  onFault: (fault: StorageFault) => void;
  /** [CMD-28] Whether a text field has the focus (`isTextField`, ADR 102): `editing`, and the countdown's pause ([UI-17]). */
  textFocused: () => boolean;
  /** [UI-86] Whether key glyphs show now (`input-mode.ts`): reactive, so the menus, the palette and the drag's hint follow it. */
  keyGlyphs: () => boolean;
  /** [UI-83] ADR 172: the window's arrangement, phone or desktop (`arrangement.ts`); injected, as the store reads no `window`. */
  arrangement: Arrangement;
  /** R-316, D96: the window's main pointer (`arrangement.ts`'s `windowPointer`); injected, as the arrangement. */
  pointer: Pointer;
  /** [UI-83] [UI-84] P2: resolves once what the page shows now has been painted (`windowPainted`); injected, as the store reads no `window`. */
  painted: () => Promise<void>;
  /** [UI-87] ADR 172 decision 3: the browser's history (`history.ts`), whose entries let iOS's edge swipe and the browser's back reach Back; injected, as the store reads no `window`. */
  history: HistoryHost;
  /** [CMD-28] B-58 (D63): types a character into the field a key before it opened, once it has the focus (`type-ahead.ts`); injected, as the store reads no `document`. */
  typeAhead: CommandDeps['typeAhead'];
  /**
   * Waits a test shortens (`devTimings`): how long a task that stops matching stays in place ([UI-17];
   * else LINGER_MS), how long a click waits for a second ([UI-55], [UI-69]; else DOUBLE_CLICK_MS) and how long a lost
   * connection reads as syncing ([UI-76]; else LOST_GRACE_MS).
   */
  timings?: { lingerMs?: number; doubleClickMs?: number; lostGraceMs?: number };
  /** [UI-100] [DATA-03] Calls `moved` at each minute while the page is shown, and as it is shown again (ui's `createMinute`); injected, as the store reads no `document` (ADR 112). Each is the minute's turn: a new day and a jump of the clock are noticed there (R-453). */
  watchMinute: (moved: () => void) => void;
  /** [UI-90] This window and the app's windows open now (`PageLife`), for the text each keeps while hidden. */
  windows: TypingDeps['windows'];
  /** Dev only: lets an end-to-end test hold the queue (`exposeQueueHold`, ADR 055); injected, as the store reads no `window` (ADR 112). */
  exposeQueue?: (post: (job: () => Promise<void>, name: string) => void) => void;
  /** Dev only: each job's queries and rows against its ceilings (`jobCeilings`, ADR 186). */
  aroundJob?: AroundJob;
}

/**
 * Synced settings as the schema read them in the last refresh, for the views to follow: no copy to go stale (R-11). The week's
 * first day ([UI-47]); times 24- or 12-hour ([UI-98]); the morning summary's time ([UI-106]); the Workdays ([DATA-62]).
 */
function settingsOf(schema: ShallowRef<Schema | null>) {
  const read = <T>(what: string, of: (s: Schema) => T) => computed(() => {
    if (!schema.value) throw new Error(`The ${what} was read before the first refresh.`);
    return of(schema.value);
  });
  /** [UI-98] B-125: the time format where a time can show before the first refresh (the sync status): the default until then. */
  const timeFormatOrDefault = (): TimeFormat => schema.value?.timeFormat ?? DEFAULT_TIME_FORMAT;
  return { weekStartNow: read('week start', (s) => s.compile.weekStart), timeFormat: read('time format', (s) => s.timeFormat), morningTime: read('morning time', (s) => s.morningTime), workdays: read('workdays', (s) => s.workdays), timeFormatOrDefault };
}

export async function createAppStore(o: AppOptions) {
  // ADR 159: each module after everything it calls, so nothing reads or runs before it is built.
  const core = createContext({ storage: o.storage, device: o.device, clock: o.clock });
  const registry = createDefaultRegistry();
  const undo = new TrackedUndoStack(); // [CMD-15] its availability followed by the views (`undo-history.ts`)

  const schema = shallowRef<Schema | null>(null);
  const { weekStartNow, timeFormat, morningTime, workdays, timeFormatOrDefault } = settingsOf(schema);
  /** A command's title as shown: worked out from what is loaded when it names a property ([PROP-23]). */
  const titleOf = (id: string): string => registry.titleOf(id, schema.value ?? NOTHING_LOADED);
  /** [UI-61] A key as shown (tooltips, menus, the palette, a `keys:…` written out), from the registry; nothing while the glyphs are hidden ([UI-86]): the one formatter (R-281). */
  const keyOf = keyOfFor((id) => registry.keyOf(id, o.platform), o.platform, o.keyGlyphs);
  /** ADR 104: whether a command deletes something, for the look of a control that runs it. */
  const dangerOf = (id: string): boolean => registry.dangerOf(id);
  const state = createAppState({ folds: await readFolds(o.localState), today: o.clock.today(), device: o.device, relay: o.account.relay, paused: o.account.paused, phone: o.arrangement.phone(), finger: o.pointer.finger() });
  const view = computed(() => state.views.find((v) => v.id === state.viewId));

  // ---------------------------------------------------------------- toasts and the queue

  // [UI-72] ADR 060: an Undo toast records the undo history's version; it goes once the history moves on.
  const toasts = createToasts({ timers: windowTimers, version: () => undo.version, phone: () => state.phone, changed: (t) => (state.toast = t) });
  const showRepairs = (r: MaintenanceReport) => { const text = repairToast(r); if (text) toasts.show(text); }; // [TREE-09] ADR 086: the repairing device says so
  // [UI-73] What a failed command or list load says (ADR 052); never silent.
  const { problemOf, showProblem } = problemReporter({ titleOf, log: logRaw, show: (text) => toasts.show(text) });
  const { enqueue, post, enqueueOrThrow, settled, within, afterEveryJob } = storeQueue(o, state, (error, job) => toasts.show(problemOf(error, job)));

  // ---------------------------------------------------------------- the list, the Trash, the sidebar (`state/loading.ts`, `state/screens.ts`, `state/chrome.ts`)

  const { justShifted, shownFilter, listPending, listRows, navigable, heldIds, loadOutline, loadRows, rowsInView, rowData, refresh, showList, countViews, minuteTurn, onRefresh } = createLoading({
    state, core, schema, view, clock: o.clock, localState: o.localState,
  });
  const tagNames = computed(() => state.tags.map((u) => u.tag));
  const { showScreen, toList, afterClose, closeScreen, openTrash, openHelp, moveInTrash, trashRows, trashActions } = createScreens({ state, core, post, enqueue, painted: o.painted, onRefresh, timeFormat: timeFormatOrDefault });
  // [SYNC-03] ADR 057: the storage's change signal is the one trigger for a refresh (`changes.ts`), subscribed at start.
  const changes = trackChanges({ post, refresh, maintenance: async () => showRepairs(await maintenance(core)) });
  /** [CMD-45] The views as the sidebar shows them, and a view's ⌘1–9 key; [UI-04] [VIEW-17] the sidebar, the list's header and the notice above it. */
  const { sidebarViews, jumpKey } = sidebarJumps(state, keyOf);

  // ---------------------------------------------------------------- tasks that stop matching ([UI-17], [UI-42]), the selection, the side pane

  const { lingerMs, lingerIfElsewhere, lingerIfLeft, stopAll: stopCountdowns, watch: watchLeaving, syncLingerTimers } = createLingering({
    state, core, schema, view, registry, shownFilter, loadOutline, sidebarViews, showToast: (m) => toasts.show(m), post, textFocused: o.textFocused, lingerMs: o.timings?.lingerMs, onRefresh, undo,
  });
  const { keyFor, selectNow, openTask, select, openRow, onRowContext, rowMenuReady, moveSelection, selectAll, startSelecting, stopSelecting, openView, oneTask, detailTask, allSelectedDone } = createSelection({
    state, core, schema, onRefresh, afterEveryJob, navigable, post, enqueue, localState: o.localState, loadOutline, loadRows, stopCountdowns, painted: o.painted,
  });
  const { setExpanded, foldActions, unfoldGroup } = createFolding({ state, localState: o.localState, listRows, navigable }); // [CMD-55] (`state/folding.ts`)
  // [UI-51] [CMD-50] (`state/panes.ts`)
  const { pane, paneShown, actions: paneActions } = createPanes({ state, schema, clock: o.clock, detailTask, allSelectedDone, offers: offersNow }); // R-425: `offersNow`, below the commands

  // ---------------------------------------------------------------- commands; what they reach above them is connected below (ADR 159 decision 2)

  const { now, on, context, run, runKey, typingAhead, runNow, runNowCreated, runThen, runThenNow, idle, answerAsk, connect, viewCommands, commandsOn } = createCommands({
    state, core, registry, undo, schema, view, listRows, enqueue, settled, within, changes, toasts, problemOf, download: o.download, textFocused: o.textFocused, typeAhead: o.typeAhead, paneShown, closeScreen,
    lingering: { watch: watchLeaving, lingerIfLeft, lingerIfElsewhere }, openView, selectNow, stopSelecting, loadRows, setExpanded,
  });
  /** [UI-103] R-425: whether the registry offers a command on what is selected now, as the palette and the menus ask it: the panes' Repeat row. */
  function offersNow(id: CommandId): boolean { return commandsOn(now()).includes(id); }

  // ---------------------------------------------------------------- what runs commands: tags, editing, entry, menus, the view editor, the quick filter, pickers

  /** [UI-65] The one tag list (R-11), and Settings → Tags. */
  const { load: loadTags, move: moveTag, actions: tagActions } = tagList({ core, state, post, run, runThen, listCursor, onRefresh });
  /** [UI-69] The row editor (`state/row-editor.ts`). */
  const rowEditor = createRowEditor({ state, schema, loadTags, timeZone: () => core.clock.timeZone });
  // [CMD-27] [UI-52] (`state/entry.ts`)
  const { entryRow, quickEntry, entry, startEntry, reopenEntry, followCreated } = createEntry({
    state, core, listRows, view, schema, tagNames, weekStart: weekStartNow, workdays, timeFormat, keyFor, setExpanded, unfoldGroup, enqueue, runNow, on, loadTags, post, selectNow, timers: windowTimers, loadOutline,
  });
  const { sidebar, viewNotice, countText, header } = createChrome({ state, core, schema, view, sidebarViews, jumpKey, viewCommands }); // [UI-04] [VIEW-17]
  /** [UI-50] [UI-57] [UI-63] The right-click menus (`state/menus.ts`); the sidebar's acts on the open view, nothing selected, or on the phone the view pressed (D77). */
  const { contextMenu, viewMenu, runViewMenu, taskScreenMenu, viewScreenMenu, selectionBar, runSelectionBar, trashCommands } = createMenus({
    state, titleOf, keyOf, viewCommands, commandsOn, now, run, allSelectedDone: () => allSelectedDone.value,
  });
  // [UI-20] [UI-21] [UI-67] (`state/editor.ts`)
  const { leaveEditor, openFromOutside, openFromSidebar, onViewContext, editorLeave, openViewEditor, saveView, chipOptions, editorSession, ui: editorUi } = createEditor({
    state, core, schema, enqueue, runThenNow, closeScreen, showScreen, toList, openView, showProblem, onRefresh, loadTags,
  });
  const { showViews, phoneTop, goBack, menuShown } = createPhoneStack({ state, toList, arrangement: o.arrangement, pointer: o.pointer, paneShown, back: { host: o.history, post, closeScreen, afterClose, leaveEditor, taskShown: () => pane.value?.kind === 'detail' } }); // [UI-83] [UI-87] ADR 172
  // [UI-59] [UI-66] ADR 030 (`state/quick-filter.ts`)
  const { quick, open: openQuickFilter, focusRequests: quickFocus, showTag } = createQuickFilter({
    state, core, schema, enqueue, loadOutline, toList, openView,
  });
  // (`state/pickers.ts`)
  const { openPicker, openFor, pickerProps, onPick, repeatBuilder } = createPickers({
    state, core, schema, weekStart: weekStartNow, workdays, tagNames, registry, context, titleOf, keyOf, jumpKey, themePreference: () => o.theme.value,
    loadTags, oneTask, enqueue, run, runNow, runNowCreated, leaveEditor, openFromOutside, openView, openTask, onRefresh,
  });

  // ---------------------------------------------------------------- dragging ([UI-18], [UI-19]): drag.ts; controls

  const drag: DragDeps = {
    state, core, keyOf, keyGlyphs: o.keyGlyphs, schema: () => schema.value, view: () => view.value, listRows: () => listRows.value,
    navigable: () => navigable.value, held: () => heldIds.value, rowData: () => rowData.value, post, enqueue, selectNow, runNow, on, loadRows, unfoldGroup,
  };
  const dragView = computed(() => drawDrag(drag));
  const runControl = controlsFor(state, { run, justShifted, select, on, trashSelect: trashActions.select, now });

  // ---------------------------------------------------------------- this device's ([UI-40], [UI-81]), Settings ([UI-22], [UI-58], [PROP-03]), sync ([UI-23])

  const { keeping, reminders, updates, wakes, readNotify } = deviceParts(o, { state, core, post, schema, onRefresh, leaveEditor, openFromOutside, openView, openTask, showProblem, toast: (m) => toasts.show(m), enqueueOrThrow, timeFormat: timeFormatOrDefault });
  const settings = createSettings({
    state, core, schema: () => schema.value, showScreen, post, run, runThen, enqueue, listCursor, jumpKey,
    tags: { load: loadTags, move: moveTag }, readKeeping: keeping.read, readNotify, onRefresh, leaveEditor, painted: o.painted,
  });
  const sync = createSync({ state, core, timeFormat: timeFormatOrDefault, post, run, runThen, localState: o.localState, account: o.account, toast: (text) => toasts.show(text), openSettings: settings.open, askToKeep: keeping.ask, onRefresh, ...(o.timings?.lostGraceMs ? { lostGraceMs: o.timings.lostGraceMs } : {}) });
  const erase = createErase({ state, core, post, run, account: o.account, shown: sync.shown }); // [UI-93] [CMD-53]

  /** [UI-60] Help → Keyboard shortcuts. */
  const shortcutGroups = computed(() => shortcutSheet(registry, o.platform, schema.value ?? NOTHING_LOADED));

  /** The UI actions a command calls, for its pinned target (ADR 055): what the command acts on comes from `t`; only the list's own moves (`moveSelection`, `selectAll`, Esc) read the live list, at their turn. */
  const uiFor = (t: Target): UiActions => ({
    ...paneActions,
    openPalette: () => openPicker('palette', t),
    // [UI-74] the list on screen; a Settings list's move is returned, so the queue waits and reports an error
    moveSelection: (delta, extend) => (state.screen === 'trash' ? moveInTrash(delta) : state.screen === 'settings' ? settings.cursors[state.settings.section]?.(delta) : moveSelection(delta, extend)),
    // [CMD-24] [CMD-28] Esc: the innermost thing open, else the selection (escape.ts)
    closeDetail: () => closeInnermost(state, closeScreen),
    selectAll, startSelecting, stopSelecting, // [CMD-24] [UI-85]
    openQuickFilter,
    ...foldActions(t), // ← →, [CMD-55]
    startRename: () => rowEditor.startRename(t.selection[0] ?? null), // [UI-69]
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, property) => openFor(kind, t, property),
    jumpToPinnedView: (n) => leaveEditor(async () => {
      const v = sidebarViews.value.inOrder[n - 1]; // [CMD-45]
      if (v) await openView(v.id);
    }),
    showShortcuts: () => leaveEditor(() => openHelp('keys')), // [UI-60]
    openHelp: (page) => leaveEditor(() => openHelp(page)),
    openTrash: () => leaveEditor(openTrash),
    promptNewTask: (kind) => startEntry(kind, t.selection),
    ...editorUi,
    pickSidebarGroup: () => openPicker('pin-group', t),
    showTag, openTask, // [UI-66] [UI-103]
    askCompleteSubtasks: (question) => void (state.ask = { ...question, target: t }),
    confirmKeyTakeover: (question) => void (state.settings.keyConfirm = question),
    ...sync.ui, // [UI-23]
    ...erase.ui, // [UI-93]
    ...settings.ui, // [UI-22] [UI-94]
    showViews, back: goBack, // [UI-83] [UI-87]
  });
  const device = deviceActions(o, { label: async (label) => void (state.settings.device = await renameDevice(o.localState, core, label)), sync: sync.device, erase: erase.device, keep: keeping.ask, notify: reminders, updates: updates.device });
  // [UI-74] ↑ ↓ reach a Settings list; [UI-87] on the phone only on the list's own screen (review F3 of 8e79ece)
  connect({ ui: uiFor, device, propertyCreated: settings.propertyCreated, settingsList: () => settings.cursors[state.settings.section] !== undefined && (!state.phone || state.settings.phoneScreen === 'section'), quickFocus, followCreated });

  // ---------------------------------------------------------------- start-up: the queue's first job (ADR 159 decision 4)

  const typing = await startUp(o, { core, state, post, enqueueOrThrow, changes, keeping, followSync: sync.follow, showList, countViews, refresh, minuteTurn, updates, listenForClicks: reminders.listen, startWakes: wakes.start, typing: { openView, reopenEntry, selectNow, startRename: rowEditor.startRename, loadRows, shown: (id) => taskShown(listRows.value, id) } });

  return {
    state: readonly(state), core, schema: computed(() => schema.value), listRows, listPending, rowData, heldIds, sidebar, header, run, on, runKey, typingAhead, takesKey: (keys: string) => takesKeyOn(registry, shownScreen(state, paneShown), keys, () => context(now())), shown: computed(() => shownScreen(state, paneShown)), idle, rowsInView, select, openRow,
    pickerProps, repeatBuilder, contextMenu, onRowContext, rowMenuReady, viewMenu, runViewMenu, taskScreenMenu, viewScreenMenu, selectionBar, runSelectionBar, menuShown, onViewContext, wakeLines: computed(() => wakes.lines()), copyWakeLog: wakes.copy, pageHiddenForWakes: wakes.hidden, weekStart: weekStartNow, workdays, timeFormat, morningTime, notifyShown: computed(() => (o.notifier ? { state: notifyState(state.notify.on, state.notify.permission), switchOn: notifySwitchOn(state.notify.on, state.notify.permission), full: state.notify.full, words: notifyWords(o.notifier.os) } : null)), quick, countText, pane, entry, entryRow, quickEntry, onPick, runControl, focusMoved: syncLingerTimers, toastHold: toasts.hold,
    // R-19: `state` is read-only outside the store; UI state changes through these and commands. The editors' own objects (core's types) come apart from it.
    showProblem, cursorShown: (on: boolean) => void (state.showCursor = on), endRename: rowEditor.endRename, closePicker: () => void (state.picker = null), editorSession, editOwn: rowEditor.editOwn, answerAsk, viewNotice, openFromSidebar, editorLeave, saveView, trashRows, trashCommands, trashActions,
    // R-160: what only tests read, apart (signature store-testing-in-product): the open view, the click guard, the editor opened as a job,
    // and the undo history's version (R-364: the sweep's, as a toast's Undo records it, ADR 060).
    testing: { view, justShifted, navigable, undoVersion: () => undo.version, openViewEditor: (...a: Parameters<typeof openViewEditor>) => enqueue(() => openViewEditor(...a), 'Open the view editor') },
    ...queuedScreens({ enqueue, closeScreen: () => closeScreenAtItsTurn(state, closeScreen), openSettings: settings.open, openHelp }), ...deviceShown(o),
    // Settings: its actions, Settings → Views' rows and highlight, Tags' actions, Properties' list and selection (R-86).
    settings: {
      actions: settings.actions, views: settings.settingsViews, selectView: settings.selectView, tagActions: { ...tagActions, select: settings.opensPanel(tagActions.select) }, keep: keeping.shown,
      editableProperties: settings.editableProperties, builtinInherited: settings.builtinInherited, builtinChips: settings.builtinChips, builtinChipNotes: settings.builtinChipNotes,
    },
    erase: { actions: erase.actions, question: erase.question }, pageHidden: typing.pageHidden, recheckNotify: reminders.recheck, pageShown: typing.pageShown, // [UI-93]; [UI-90] ADR 175, from `page-life`
    phoneTop, // [UI-83] ADR 172
    sync: { actions: sync.actions, phrase: sync.phrase, accountId: sync.accountId, shown: sync.shown, deviceCode: sync.deviceCode }, // [UI-23] [UI-76] [UI-77] [UI-80]
    chipOptions, tagNames, shortcutGroups, titleOf, keyOf, dangerOf, lingerMs, doubleClickMs: o.timings?.doubleClickMs, dragView,
    ...dragControls(drag),
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;

/** ADR 159 decision 4: the queue's first job; ADR 181: it shows the list, and the counts, then the repairs, are the jobs after it. */
function startJob(o: Pick<AppOptions, 'newAccount' | 'storage'>, d: Pick<SectionDeps, 'core' | 'post'> & {
  changes: ChangeTracker; keeping: { start: () => Promise<void> }; showList: () => Promise<void>; countViews: () => Promise<void>;
  /** ADR 167's one reader of how this device syncs ([UI-111]: the shell's mark brought in line once a start). */
  followSync: () => Promise<void>;
}) {
  return async () => {
    if (o.newAccount) await seedNewAccount(d.core); // ADR 083: seeds only a new account
    d.post(d.countViews, 'Count the views'); // ADR 181 decision 4: the page draws when this job ends, so the counts come next
    d.post(d.followSync, 'Follow this device’s sync'); // [UI-111] after the counts: the page first
    d.changes.start((l) => o.storage.onChange(l)); // after start's own writes; ADR 181: the repairs after the counts, the list shown first
    await d.keeping.start(); // [UI-40] a joined account's note, and what the browser says
    await d.showList();
  };
}

type ControlOptions = Parameters<typeof controlRunner<Target>>[0];

/** [UI-61] A control's click (ADR 101): its command, on its row (a list row, or the Trash's), its view (ADR 104) or its tasks (ADR 164) when it names one. */
function controlsFor(state: AppState, d: Pick<ControlOptions, 'run' | 'justShifted'> & {
  select: (row: string, how: 'replace') => unknown; on: ControlOptions['list']['target']; trashSelect: ControlOptions['trash']['select']; now: () => Target;
}) {
  return controlRunner<Target>({
    run: d.run, inTrash: () => state.screen === 'trash', justShifted: d.justShifted, sameSpotPx: SAME_SPOT_PX,
    list: { select: (row) => d.select(row, 'replace'), target: d.on }, // a row's tasks, or a control's (ADR 164)
    trash: { select: d.trashSelect, target: (row) => onTrashRow(d.now(), row) },
    view: (id) => viewTarget(state.views, id), // [UI-58] ADR 104
  });
}

/**
 * ADR 053: everything that reads or changes list state runs in one serial queue, so a fast typist's keys apply in order
 * (e.g. switching view, then moving the selection in the new view). A job that throws is toasted (`toast`); a slow one
 * holds the next and says so ([UI-92], ADR 177), never a fault. R-319: `afterEveryJob` connects what follows at the end
 * of every job, once it exists (the selection's `settleSummary`).
 */
function storeQueue(o: Pick<AppOptions, 'aroundJob' | 'onFault'>, state: AppState, toast: (error: unknown, job: string) => void) {
  let afterJob: () => Promise<void> | void = () => undefined;
  const runner = createRunner({
    after: () => afterJob(),
    busy: { afterMs: BUSY_AFTER_MS, longMs: BUSY_LONG_MS, show: (busy) => (state.busy = busy) }, ...(o.aroundJob ? { around: o.aroundJob } : {}), // ADR 186: dev builds' ceilings
    // [UI-73] a write storage reports failed (Q72): the banner, not a toast
    report: (error, job) => (error instanceof StorageWriteError ? o.onFault({ kind: 'runtime', detail: error }) : toast(error, job)),
  });
  return { ...runner, afterEveryJob: (after: () => Promise<void> | void) => void (afterJob = after) };
}

/** ADR 159 decision 4: the start: its job first in the queue, then what follows this device and the day; its error is App.vue's to show ([UI-73]). */
async function startUp(o: Pick<AppOptions, 'newAccount' | 'storage' | 'localState' | 'theme' | 'textSize' | 'watchMinute' | 'exposeQueue' | 'windows'>, d: Parameters<typeof startJob>[1] & { state: AppState;
  enqueueOrThrow: Runner['enqueueOrThrow']; refresh: () => Promise<void>; minuteTurn: () => Promise<void>; updates: { listen: () => void };
  /** [UI-110] Listens for reminders' clicks; a click that launched the app is handed over then (R-442). */
  listenForClicks: () => void;
  /** [UI-108] ADR 208: hears iOS's background wakes, and takes one that launched the app, once the account is open. */
  startWakes: () => void;
  /** [UI-90] ADR 175: what the kept text needs to come back where it was. */
  typing: Omit<TypingDeps, 'state' | 'core' | 'localState' | 'post' | 'windows'>;
}) {
  const started = d.enqueueOrThrow(startJob(o, d), 'Open the account');
  followDevice(o, d); // ADR 167: its name, theme and text size as another window gives them; sync's own module follows its value
  o.watchMinute(() => d.post(d.minuteTurn, 'The minute')); // [UI-100] what names now follows the minute; [DATA-03] a new day, a wake or the clock set refreshes (R-453)
  o.exposeQueue?.(d.post);
  d.updates.listen();
  await started;
  const typing = createTyping({ ...d.typing, state: d.state, core: d.core, localState: o.localState, post: d.post, windows: o.windows });
  typing.restore(); // [UI-90] what was typed when the app was last hidden, once the start has opened its view
  d.listenForClicks(); // [UI-110] after the restore is queued, so a click that launched the app opens its task last (R-442, D151)
  d.startWakes(); // [UI-108] after the start, so a wake that launched the app plans with the account open
  return typing;
}

/** ADR 167: this device's name, theme and text size, as another window (or this one) kept them, followed in a job; writes nothing. */
function followDevice(o: Pick<AppOptions, 'localState' | 'theme' | 'textSize'>, d: Pick<SectionDeps, 'core' | 'post'> & { state: AppState }) {
  o.localState.onChange(() => d.post(async () => {
    const label = await readLocal(o.localState, DEVICE_LABEL);
    if (label !== undefined) d.core.device = d.state.settings.device = label;
    await o.theme.follow();
    await o.textSize.follow(); // [UI-94]
  }, 'Follow this device’s name, theme and text size'));
}

/** [UI-22] [UI-94] This device's theme and text size, read from their hosts, never copied (R-11). */
function deviceShown(o: Pick<AppOptions, 'theme' | 'textSize'>) {
  return { themePreference: computed(() => o.theme.value), textSize: computed(() => o.textSize.value), textSizeChosen: computed(() => o.textSize.chosen) };
}

/** This device's own parts: keeping the data in a browser ([UI-40]), reminders ([UI-106], [UI-108]) and updates ([UI-81]). */
function deviceParts(o: Pick<AppOptions, 'keeping' | 'notifier' | 'updates' | 'localState' | 'wakes' | 'account' | 'clock'>, d: Omit<Parameters<typeof createReminders>[0], 'notifier' | 'localState'> & { leaveEditor: Parameters<typeof createUpdates>[0]['leaveEditor']; enqueueOrThrow: Runner['enqueueOrThrow']; timeFormat: () => TimeFormat }) {
  const { leaveEditor, enqueueOrThrow, timeFormat, ...shared } = d;
  const reminders = createReminders({ ...shared, notifier: o.notifier, localState: o.localState });
  const wakes = wakesFor(o, { state: d.state, enqueueOrThrow, post: d.post, plan: reminders.plan, toast: d.toast, timeZone: () => d.core.clock.timeZone, timeFormat });
  return {
    keeping: createKeeping({ state: d.state, post: d.post, showProblem: d.showProblem, keeping: o.keeping, localState: o.localState }),
    reminders, wakes,
    updates: createUpdates({ state: d.state, post: d.post, updates: o.updates, leaveEditor }),
    /** [UI-106] Settings → Notifications opened: what the OS says now; [UI-113] the wake log as kept. */
    readNotify: async () => {
      await reminders.shown();
      await wakes.read();
    },
  };
}

/** [UI-108] [UI-113] ADR 208: iOS's background wakes, on this device's sync and clock; their times worded as the sync status's ([UI-98]). */
function wakesFor(o: Pick<AppOptions, 'wakes' | 'account' | 'clock'>, d: Pick<WakesDeps, 'state' | 'enqueueOrThrow' | 'post' | 'plan' | 'toast'> & { timeZone: () => string; timeFormat: () => TimeFormat }) {
  const { state } = d;
  return createWakes({
    ...d, shell: o.wakes, sync: () => (state.sync.relay === null ? null : { relay: state.sync.relay, paused: state.sync.paused }),
    watchSyncStatus: o.account.watchSyncStatus, now: () => instantMs(o.clock.now()), timers: windowTimers, copy: o.account.copy,
    timeOf: (at) => formatStatusTime(at, state.today, d.timeZone(), d.timeFormat()),
  });
}

/** R-143: what only this device's app does for a command: its label, its theme ([CMD-49]) and text size ([CMD-54]), sync ([UI-23]), erasing ([CMD-53]), keeping the data ([UI-40]), notifications ([UI-106]) and updates ([UI-81]). */
function deviceActions(o: Pick<AppOptions, 'theme' | 'textSize'>, d: { label: DeviceActions['renameDevice']; sync: Pick<DeviceActions, 'startSync' | 'joinAccount' | 'pauseSync' | 'removeSync'>; erase: Pick<DeviceActions, 'eraseData'>; keep: DeviceActions['protectData']; notify: { setNotify: DeviceActions['setNotify']; openSettings: DeviceActions['openNotifySettings'] }; updates: Pick<DeviceActions, 'reloadToUpdate' | 'hideUpdate'> }): DeviceActions {
  return { renameDevice: d.label, setNotify: d.notify.setNotify, openNotifySettings: d.notify.openSettings, setTheme: (theme) => o.theme.set(theme), textSize: () => o.textSize.value, setTextSize: (size) => o.textSize.set(size), ...d.sync, ...d.erase, protectData: d.keep, ...d.updates };
}

/**
 * ADR 127 decision 3 (ADR 053 decision 5): the surface's screen switches and the reads behind them are jobs, so a
 * key queued before a click acts on the screen it was pressed on; inside a job, the modules' own stay direct.
 */
function queuedScreens<S extends unknown[], H extends unknown[]>(d: {
  enqueue: Runner['enqueue'];
  closeScreen: () => void;
  openSettings: (...a: S) => Promise<void>;
  openHelp: (...a: H) => void;
}) {
  return {
    closeScreen: () => d.enqueue(d.closeScreen, 'Close the screen'),
    openSettings: (...a: S) => d.enqueue(() => d.openSettings(...a), 'Open Settings'),
    openHelp: (...a: H) => d.enqueue(() => d.openHelp(...a), 'Open Help'),
  };
}
