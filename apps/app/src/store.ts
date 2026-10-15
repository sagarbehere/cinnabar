// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]).
import {
  builtinViewId, CoreError, createContext, createDefaultRegistry, dropPreview, startAccount, repairToast, type MaintenanceReport,
  branchStatusText, dropPreviewText, taskCountText, isDropTarget, maintenance, shortcutSheet,
  UndoStack, viewBranch, viewProblems,
  renameDevice, NOTHING_LOADED,
  type Clock, type Schema, type UiActions,
  type View, groupingOf, jumpNumber, sidebarOrder,
} from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import {
  SAME_SPOT_PX, rowOwn, LINGER_MS, formatHeaderDate, viewSummary, taskOfKey, listCursor, QUEUE_WATCHDOG_MS, createToasts, windowTimers,
  type IconName,
  type ThemePreference,
} from '@cinnabar/ui/logic';
import { computed, readonly, shallowRef } from 'vue';
import { trackChanges } from './changes';
import { showsTags, tagList } from './state/tag-list';
import { dragOver, dragView as drawDrag, endDrag, startDrag, type DragDeps, type DragPoint } from './drag';
import { problemReporter } from './errors';
import { createLingering } from './state/linger';
import { closeInnermost } from './escape';
import { takesKeyOn } from './screen-keys';
import { controlRunner } from './controls';
import { createRunner, StuckJobError } from './runner';
import { onTrashRow, type Target } from './target';
import { toastWordsFor } from './toast-words';
import { BUILTIN_STYLE, viewIcon } from './view-style';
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

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  device: string;
  platform: 'mac' | 'other';
  /** The device's theme preference ([UI-02], [UI-22]). */
  theme: { readonly preference: ThemePreference; set(next: ThemePreference): Promise<void> };
  /** Saves a file for the user (the JSON export). */
  download?: (name: string, text: string) => void;
  /** [VIEW-02] This device has just created the account: its built-in views are written now, once (ADR 083). */
  newAccount: boolean;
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
  const builtinKeyOf = new Map(Object.keys(BUILTIN_STYLE).map((k) => [builtinViewId(core, k), k]));

  const schema = shallowRef<Schema | null>(null);
  /** The week's first day, as the schema read it in the last refresh: no copy to go stale (R-11, [UI-47]). */
  const weekStartNow = computed(() => { if (!schema.value) throw new Error('The week start was read before the first refresh.'); return schema.value.compile.weekStart; });
  /** A command's title as shown: worked out from what is loaded when it names a property ([PROP-23]). */
  const titleOf = (id: string): string => registry.titleOf(id, schema.value ?? NOTHING_LOADED);
  /** [UI-61] A command's key as shown (tooltips, menus, the palette), from the registry. */
  const keyOf = (id: string): string | undefined => registry.keyOf(id, o.platform);
  const state = createAppState({ collapsed: (await o.localState.get<string[]>('collapsed')) ?? [], today: o.clock.today(), device: o.device });

  const view = computed(() => state.views.find((v) => v.id === state.viewId));
  const builtinKey = (id: string) => builtinKeyOf.get(id);

  // ---------------------------------------------------------------- the screens in the list's place (`state/screens.ts`)

  const { leaveList, closeScreen, loadTrash, openTrash, openHelp, moveInTrash, trashRows, trashActions } = createScreens({
    state, core, timeZone: o.clock.timeZone, post: (job, name) => post(job, name), run: (id) => run(id),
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
  }
  const tagNames = computed(() => state.tags.map((u) => u.tag));

  // [UI-72] ADR 060: an Undo toast records the undo history's version; it goes once the history moves on.
  const toasts = createToasts({ timers: windowTimers, version: () => undo.version, changed: (t) => (state.toast = t) });
  const showRepairs = (r: MaintenanceReport) => { const text = repairToast(r); if (text) toasts.show(text); }; // [TREE-09] ADR 086: the repairing device says so
  showRepairs(await startAccount(core, { created: o.newAccount })); // ADR 083, ADR 057: seeds only a new account; repairs at start and after each change (`changes`), never in a refresh
  // [UI-73] What a failed command or list load says (ADR 052); never silent.
  const { problemOf } = problemReporter({ titleOf, log: (e) => console.error(e) });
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
  const dangerOf = (id: string): boolean => registry.get(id)?.danger === true;

  /** [CMD-45] The views as the sidebar shows them, top to bottom: ⌘1–9 count them. */
  const sidebarViews = computed(() => sidebarOrder(state.views, state.groups));
  /** [UI-61] [CMD-45] A view's ⌘1–9 key, as its tooltip, the palette and Settings show it. */
  const jumpKey = (id: string) => {
    const n = jumpNumber(sidebarViews.value, id);
    return n ? keyOf(`view.jump.${n}`) : undefined;
  };

  /** [VIEW-17] The notice above the list when the open view's task is done, in the Trash or gone. */
  const viewNotice = computed(() => {
    const s = schema.value;
    const v = view.value;
    const b = s && v && state.screen === 'list' ? viewBranch(s, v) : null;
    if (!b || b.state === 'open') return null;
    const message = `${branchStatusText({ state: b.state, title: b.title })}.`;
    const ids = b.state === 'gone' ? ['view.delete'] : [...(b.state === 'trash' ? ['view.restoreTask'] : []), ...(v!.pinned ? ['view.unpin'] : []), 'view.delete'];
    const icon: IconName = b.state === 'done' ? 'check' : b.state === 'trash' ? 'trash' : 'blocked';
    return { message, icon, actions: ids.map((id) => ({ id, label: titleOf(id) })) };
  });

  const sidebar = computed(() => {
    const s = schema.value;
    const repairNote = (v: View) => (s ? viewProblems(s, v)[0] : undefined); // [PROP-12] why it needs repair, if it does
    const { builtin, sections } = sidebarViews.value; // [CMD-45] [VIEW-16] pinned views, built-ins included
    const builtinEntry = (v: View) => {
      const style = BUILTIN_STYLE[builtinKey(v.id) ?? ''];
      return { id: v.id, name: v.name, icon: viewIcon(v.icon), tone: style?.tone, filled: style?.filled, count: style?.counted ? state.counts[v.id] : undefined, keys: jumpKey(v.id), repairNote: repairNote(v) };
    };
    const entry = (v: View) => {
      const b = s ? viewBranch(s, v) : null; // [VIEW-17]
      return {
        id: v.id, name: v.name, icon: viewIcon(v.icon), count: state.counts[v.id],
        repairNote: repairNote(v),
        ...(b?.state === 'done' || b?.state === 'trash' ? { finished: { state: b.state, text: branchStatusText({ state: b.state, title: b.title }) } } : {}),
        keys: jumpKey(v.id),
      };
    };
    return { builtin: builtin.map(builtinEntry), groups: sections.map((x) => ({ id: x.group ?? 'saved', name: x.name, views: x.views.map(entry) })) };
  });

  /** [UI-04] "12 tasks", the sidebar's count, or "3 of 12 tasks" while the quick filter narrows the view ([UI-59]). */
  const countText = computed(() => {
    const total = state.counts[state.viewId]; // none for a view that needs repair: its (empty) list's count, no "of" ([PROP-18])
    return total === undefined ? taskCountText(state.count) : state.quick?.applied ? taskCountText(state.count, total) : taskCountText(total);
  });

  const header = computed(() => {
    const v = view.value;
    const s = schema.value;
    if (!v || !s) return null;
    const style = v.is_builtin ? BUILTIN_STYLE[builtinKey(v.id) ?? ''] : undefined;
    // [UI-04] The date, then how many tasks the view matches (as in the sidebar).
    const subtitle = `${formatHeaderDate(state.today)} · ${countText.value}`;
    return { title: v.name, icon: viewIcon(v.icon), tone: style?.tone, filled: style?.filled, subtitle, summary: viewSummary(viewProblems(s, v)[0], v.filter, s.filter, groupingOf(v)) };
  });

  // ---------------------------------------------------------------- commands

  const toastWords = () => toastWordsFor(state.today, schema.value);

  /** The UI actions a command calls, for its pinned target (ADR 055): none of them reads the live selection. */
  const uiFor = (t: Target, command?: string): UiActions => ({
    ...paneActions,
    openPalette: () => openPicker('palette', t),
    // [UI-74] the list on screen; a Settings list's move is returned, so the queue waits and reports an error
    moveSelection: (delta, extend) => (state.screen === 'trash' ? moveInTrash(delta) : state.screen === 'settings' ? settings.cursors[state.settings.section]?.(delta) : moveSelection(delta, extend)),
    // [CMD-24] [CMD-28] Esc: the innermost thing open, else the selection (escape.ts)
    closeDetail: () => closeInnermost(state, closeScreen),
    selectAll,
    openQuickFilter,
    setExpanded: (expanded) => (t.active ? setExpanded(taskOfKey(t.active), expanded) : undefined),
    // [UI-69] The row editor, with the task's own fields as tints ([UI-70]).
    startRename: async () => {
      const id = t.selection[0] ?? null;
      const row = id ? state.rows.get(id) : undefined;
      state.editOwn = row && schema.value ? rowOwn(row, schema.value, state.today) : undefined;
      state.editingId = id;
      await loadTags(); // [CMD-43] for completing `#`
    },
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, key) => (kind === 'property' && key ? openPicker('property-value', t, { key, command }) : openPicker(kind, t, { command })),
    editFilter: () => openViewEditor(state.viewId, { tab: 'text' }), // `/`: the filter as text
    jumpToPinnedView: (n) => leaveEditor(async () => {
      const v = sidebarViews.value.inOrder[n - 1]; // [CMD-45]
      if (v) await selectView(v.id);
    }),
    showShortcuts: () => leaveEditor(() => openHelp('keys')), // [UI-60]
    openHelp: (page) => leaveEditor(() => openHelp(page)),
    openTrash: () => leaveEditor(openTrash),
    promptNewTask: (kind) => startEntry(kind, t.selection),
    openViewEditor: (viewId, tab) => openViewEditor(viewId, tab ? { tab } : {}),
    openSettings: (section, focus) => leaveEditor(() => settings.open(section, focus)),
    renameDevice: async (label) => void (state.settings.device = await renameDevice(o.localState, core, label)),
    setTheme: (theme) => o.theme.set(theme), // [CMD-49]
    pickSidebarGroup: () => openPicker('pin-group', t, { command }),
    showTag,
    askCompleteSubtasks: (question) => void (state.ask = { ...question, target: t }),
    confirmKeyTakeover: (question) => void (state.settings.keyConfirm = question),
  });

  const { now, on, context, run, runKey, runNow, runThen, idle, saveRowEdit, answerAsk } = createCommands({
    state, core, registry, undo, schema, view, enqueue, changes, toasts, problemOf, download: o.download, textFocused: o.textFocused, ui: uiFor,
    paneShown: () => paneShown(), settingsList: () => settings.cursors[state.settings.section] !== undefined, quickFocus: () => quickFocus(), closeScreen,
    lingering: { lingers: (id, args) => lingers(id, args), matchedInView: () => matchedInView(), lingerIfLeft: (ids) => lingerIfLeft(ids), lingerIfElsewhere: (id, note) => lingerIfElsewhere(id, note) },
    followCreated: (id, entry) => followCreated(id, entry), selectView: (id) => selectView(id), selectNow: (key, mode) => selectNow(key, mode), loadRows, setExpanded,
  });

  // ---------------------------------------------------------------- selection and view (`state/selection.ts`)

  const { keyFor, selectNow, select, openRow, onRowContext, selectTasks, moveSelection, selectAll, selectView, oneTask, rowsOf, detailTask, selectedRows } = createSelection({
    state, navigable, post, localState: o.localState, loadOutline, stopCountdowns: () => stopCountdowns(), closeScreen,
  });

  // ---------------------------------------------------------------- the side pane ([UI-51], [CMD-50]; `state/panes.ts`)

  const { bulk, detail, paneShown, actions: paneActions } = createPanes({ state, schema, clock: o.clock, detailTask, selectedRows });

  // ---------------------------------------------------------------- continuous entry ([CMD-27], [UI-52]; `state/entry.ts`)

  const { entryRow, quickEntry, entry, startEntry, followCreated } = createEntry({
    state, listRows, view, schema, tagNames, weekStart: weekStartNow, keyFor, setExpanded, enqueue, runNow, on, loadTags: () => loadTags(),
  });

  /** [UI-57] A right-click on a sidebar view opens it; the menu then acts on the open view. */
  function onViewContext(id: string) {
    if (id !== state.viewId) post(() => selectView(id), 'Open the view'); // ADR 053
  }

  /** [UI-50] [UI-57] [UI-63] The right-click menus (`state/menus.ts`); the sidebar's acts on the open view, nothing selected. */
  const { contextMenu, viewMenu, trashCommands } = createMenus({
    state, titleOf, keyOf, viewCommands: () => registry.available(context({ ...now(), selection: [] })).map((c) => c.id),
  });

  // ---------------------------------------------------------------- view editor ([UI-20], [UI-21], [UI-67]; `state/editor.ts`)

  const { leaveEditor, openFromSidebar, editorLeave, openViewEditor, saveView, editorChange, chipOptions, editorSession } = createEditor({
    state, core, schema, enqueue, runThen, closeScreen, selectView, showProblem: (e, job) => toasts.show(problemOf(e, job)),
  });

  // ---------------------------------------------------------------- quick filter ([UI-59], [UI-66], ADR 030; `state/quick-filter.ts`)

  const { quick, open: openQuickFilter, focusRequests: quickFocus, showTag } = createQuickFilter({
    state, core, schema, view, enqueue, loadOutline, leaveList, selectView, openViewEditor,
  });

  // ---------------------------------------------------------------- pickers (`state/pickers.ts`)

  const { loadPickerLists, openPicker, pickerProps, onPick } = createPickers({
    state, core, schema, weekStart: weekStartNow, tagNames, registry, context, titleOf, keyOf, jumpKey, themePreference: () => o.theme.preference,
    loadTags: () => loadTags(), oneTask, rowsOf, enqueue, run, runNow, leaveEditor, closeScreen, selectView, loadRows, selectNow,
  });

  // ---------------------------------------------------------------- tasks that stop matching ([UI-17], [UI-42]; `state/linger.ts`)

  const lingerMs = o.timings?.lingerMs ?? LINGER_MS; // [UI-17] one definition, in @cinnabar/ui
  const { pruneLingering, lingerIfElsewhere, lingerIfLeft, stopAll: stopCountdowns, lingers, matchedInView, syncLingerTimers } = createLingering({
    state, core, schema, view, registry, shownFilter, loadOutline, sidebarViews, showToast: (m) => toasts.show(m), post, textFocused: o.textFocused, lingerMs,
  });

  // ---------------------------------------------------------------- dragging ([UI-18], [UI-19]): drag.ts

  /** What dropping the first dragged task on each sidebar view would do (the same rules as a drop). */
  function dropTargets(ids: string[]): Record<string, { ok: boolean; text: string }> {
    const s = schema.value;
    const row = state.rows.get(ids[0] ?? '');
    const out: Record<string, { ok: boolean; text: string }> = {};
    if (!s || !row) return out;
    for (const v of state.views) {
      if (!isDropTarget(core, s, v)) {
        out[v.id] = { ok: false, text: '' };
        continue;
      }
      const plan = dropPreview(s, v, row);
      out[v.id] = !plan.ok
        ? { ok: false, text: '' }
        : { ok: true, text: dropPreviewText(plan, v.name, ids.length, toastWords()) };
    }
    return out;
  }

  const drag: DragDeps = {
    state, registry, platform: o.platform, schema: () => schema.value, view: () => view.value, listRows: () => listRows.value,
    navigable: () => navigable.value, rowData: () => rowData.value, select, dropTargets,
    run: (id, args, ids) => run(id, args, on(ids)), // ADR 055: on the dragged tasks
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
    state, core, schema: () => schema.value, post, run, runThen, enqueue, listCursor, selectView, openViewEditor, jumpKey, toast: (m) => toasts.show(m),
    runControl: (command, how) => runControl(command, how), tags: { load: loadTags, move: moveTag },
  });

  /** [UI-60] Help → Keyboard shortcuts. */
  const shortcutGroups = computed(() => shortcutSheet(registry, o.platform, schema.value ?? NOTHING_LOADED));


  await refresh();
  return {
    state: readonly(state), core, schema, view, listRows, rowData, sidebar, header, detail, registry, undo, run, on, runKey, takesKey: (keys: string) => takesKeyOn(registry, state.screen, keys, () => context(now())), idle, loadRows, select, openRow,
    saveRowEdit, pickerProps, contextMenu, onRowContext, viewMenu, onViewContext, settingsViews: settings.settingsViews, weekStart: weekStartNow, viewActions: settings.viewActions, tagActions, quick, countText, bulk, entry, entryRow, quickEntry, onPick, runControl, focusMoved: syncLingerTimers, toastHold: toasts.hold, platform: o.platform,
    // R-19: `state` is read-only outside the store; UI state changes through these and commands. The editors' own objects (core's types) come apart from it.
    cursorShown: (on: boolean) => void (state.showCursor = on), endRename: () => void (state.editingId = null), closePicker: () => void (state.picker = null), editorSession, editOwn: computed(() => state.editOwn), justShifted, answerAsk, viewNotice, openViewEditor, editorChange, openFromSidebar, editorLeave, saveView, closeScreen, openSettings: settings.open, openTrash, openHelp, trashRows, trashCommands, trashActions, settingsActions: settings.actions,
    themePreference: computed(() => o.theme.preference), // [UI-22] read from its host, never copied (R-11)
    selectedPropertyKey: settings.selectedPropertyKey,
    selectSettingsView: settings.selectView,
    editableProperties: settings.editableProperties, chipOptions, builtinInherited: settings.builtinInherited, shortcutGroups, keyOf, dangerOf, lingerMs, doubleClickMs: o.timings?.doubleClickMs, dragView,
    startDrag: (id: string, x: number, y: number) => startDrag(drag, id, x, y),
    dragOver: (x: number, y: number, target: DragPoint) => dragOver(drag, x, y, target),
    endDrag: () => endDrag(drag),
    cancelDrag: () => void (state.drag = null),
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;
export { CoreError };
