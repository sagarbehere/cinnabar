<script setup lang="ts">
/* eslint-disable max-lines -- the shell every screen is wired in, one prop a line: ADR 210's Workdays prop made it 501 of 500 counted lines; a small overrun gets a reasoned exception, not a split (the owner, 2026-10-31) */
import {
  AddDeviceDialog, AppShell, BulkPane, ClearedStorage, CommandButton, ConfirmDialog, CreatingTasksHelp, FatalMessage, WorkingDialog, DetailPane, DragOverlay, FilterSyntaxHelp, HelpPane, HelpScreen, Icon, TrashScreen, helpKeysFor, KEY_GLYPHS, KEY_NOTATION, KEY_OF, DANGER_OF, TITLE_OF, PickerDialog, PropertySettings, JoinHint, QuickFilterBar, RemovingHelp, SettingsScreen, SelectionBar, ShortcutsHelp, Sidebar, FloatingAdd, SyncDialog, TaskList, TextSizePanel, RepeatBuilder, Toast, UpdateBanner, ViewEditor, ViewHeader, ViewNotice,
  bindKeys, browserCamera, createMinute, MINUTE, windowPainted, windowTimers, browserTextSizeHost, browserThemeHost, createKeyScopes, holdScope, holdWhileShown, isTextField, taskShown, keepsKeys, KEY_SCOPES, keyString, provideToastHost, registryKeys, RUN_COMMAND, startTextSize, startTheme, typedCharacter, TYPE_AHEAD_WAIT_MS, MADE_MARK_MS,
} from '@cinnabar/ui';
import { BANNER_TEXT, busyShown, clearedStorageText, deviceLabel, DRAG_KEYS, FATAL_RELOADS, FATAL_TEXT, FILTER_HELP, FILTER_HELP_NOTES, instantMs, keyPlatform, platformName, REMOVE_SYNC_QUESTION, selectedTasksText, UPDATE_READY } from '@cinnabar/core';
import { FAULT_LOG } from './fault-log';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import { devClock, devSeed, devTimings, exposeFaultHook, jobCeilings, exposeQueueHold, exposeStore, exposeTestReads } from './dev';
import { afterFault, logRaw, NO_PROBLEMS, reasonOf, withFatal, type Problems } from './errors';
import { devicePhrases, type AccountStart, type ClearedPhrase } from './account-key';
import { deviceNotifier } from './tauri-notifier';
import { deviceWakes } from './tauri-wakes';
import { browserFacts, browserKeeping } from './keep-data';
import { BUILD } from './build-info';
import { versionText } from '@cinnabar/core/app-info';
import type { AppUpdates } from './service-worker';
import type { Host } from './host';
import { browserEraseSignal, openStorage, syncAccount } from './storage';
import { typingOverlayOpen, OVERLAYS } from './state/overlays';
import { createAppStore, type AppStore } from './store';
import { useListDrag } from './list-drag';
import type { PageLife } from './page-life';
import { download, saveFile, shellSaveDialog } from './download';
import { typeAhead, typesAhead, waitBehindTyped, waitForField } from './type-ahead';
import { hazedTop, markHazedTop, windowArrangement, windowPointer } from './arrangement';
import { windowKeyGlyphs } from './input-mode';
import { windowHistory } from './history';
import { followKeyboard, shownRoom } from './keyboard';

/** [UI-81] The service worker's new versions (`main.ts`); null in a native app. */
const props = defineProps<{ host: Host; updates: AppUpdates | null; life: PageLife }>();
const store = shallowRef<AppStore | null>(null);
/** [UI-102] The repeat builder as drawn, worked out once a render (its line reads every task it acts on). */
const repeatBuilder = computed(() => store.value?.repeatBuilder.props() ?? null);
/** [UI-92] [EXP-10] What slow work shows: the toasts' line, or a long command's dialog (core's `busyShown`). */
const busy = computed(() => (store.value ? busyShown(store.value.state.busy, store.value.state.working) : {}));
/** [UI-73] No database to use, or a storage error while running (ADR 052). */
const problems = ref<Problems>(NO_PROBLEMS);
function onFault(fault: StorageFault | null) {
  if (fault) logRaw(FAULT_LOG, fault.kind, fault.detail); // the raw error, for the console only
  problems.value = afterFault(problems.value, fault);
}
/** [UI-111] ADR 211: the cleared storage's question, while the start waits for its answer. */
const cleared = shallowRef<{ text: string; reopen: (() => void) | null; startOver: () => void } | null>(null);
/** [UI-111] Asks, then answers the start: the phrase reopened through the mark's relay, or a first launch once both are forgotten. */
function askCleared(found: ClearedPhrase): Promise<AccountStart> {
  return new Promise((resolve, reject) => {
    const { relay } = found.mark;
    const answer = (start: AccountStart) => {
      cleared.value = null;
      resolve(start);
    };
    cleared.value = {
      text: clearedStorageText(found.os, found.mark),
      reopen: relay === null ? null : () => answer({ kind: 'reopened', phrase: found.phrase, relay }),
      startOver: () => {
        cleared.value = null; // one answer: a second click finds nothing to run
        found.forget().then(() => answer({ kind: 'none' }), reject); // a failure stops the start, as any failure to read the phrase does
      },
    };
  });
}
/** The browser gave no persistent storage (e.g. a private window): data lives only in memory. */
const volatile = ref(false);
const list = ref<InstanceType<typeof TaskList>>();
const trash = ref<InstanceType<typeof TrashScreen>>();
// R-138, R-214: the browser read once; the device's name, its keys and the Safari tab ([UI-40]) all come from it.
const userAgent = navigator.userAgent;
const thisPlatform = platformName(userAgent, navigator.maxTouchPoints);
const camera = props.host.scanner ? browserCamera(window) : null; // [UI-23] ADR 171: Join's scanner, where the host offers one
const platform = keyPlatform(thisPlatform);
// [UI-86] Whether key glyphs show, from the last input: none after a touch, until a key.
const keyGlyphs = windowKeyGlyphs(window);
const pointer = windowPointer(window, document.documentElement); // [UI-32] [UI-66] a finger's sizes; a row's tags as text (B-78)
const browser = browserFacts({ standalone: (navigator as { standalone?: boolean }).standalone }, window, { platform: thisPlatform, userAgent }); // [UI-40] [UI-88]
markHazedTop(document.documentElement, hazedTop(thisPlatform, browser)); // [UI-88] the iPhone check's L1
// [UI-61] Tooltips show each control's key, from the command registry; a control runs its command here (ADR 101).
provide(KEY_OF, (id) => store.value?.keyOf(id)); // the store's one formatter, gated (R-281)
const { area: shownArea, measure: measureShown } = shownRoom(document.documentElement); // [UI-88] K1, B-81: a placed popover's room
provide(KEY_GLYPHS, keyGlyphs.shown); // [UI-86] for a hint made only of keys
provide(KEY_NOTATION, helpKeysFor(platform)); // [UI-86] Help's pages, whatever the input

// A control runs its command (ADR 101); one that brings the list back gives it the focus (the `shown` watch below).
provide(RUN_COMMAND, (command, how) => store.value?.runControl(command, how));
provide(DANGER_OF, (id) => store.value?.dangerOf(id) ?? false);
provide(TITLE_OF, (id) => store.value?.titleOf(id) ?? id);
const clock = devClock(); // [DATA-03] the one source of now and today
const minute = createMinute({ timers: windowTimers, life: props.life, now: () => instantMs(clock.now()) }); // [UI-100] a due chip turns red at its minute
provide(MINUTE, minute.minute);
provideToastHost(); // [UI-88] D76: a modal that stays open draws the toasts in it

const reload = () => location.reload();

const focusList = async () => {
  await nextTick();
  const s = store.value;
  if (!s || typingOverlayOpen(s.state) || isTextField(document.activeElement)) return; // R-266: something else has the keys (a dialog, a picker, a field in a pane)
  const shown = s.shown.value;
  if (shown === 'trash') trash.value?.focus(); // [CMD-32] its keys go to it
  else if (shown === 'list') list.value?.focus(); // [UI-83] not the list under the phone's views screen (R-253)
};

// [CMD-28] ADR 102: the scopes that have the keyboard, innermost first by layer. Besides these, a
// right-click menu holds its own while open. A dialog, picker or question handles its own keys, Esc
// included: an Esc that closes a picker must not also close the pane behind it.
const scopes = createKeyScopes((error) => store.value?.showProblem(error, 'A key')); // [UI-73] R-121
provide(KEY_SCOPES, scopes);
holdScope(scopes, { layer: 'drag', modal: true, inFields: true, run: bindKeys(DRAG_KEYS, { cancel: () => () => cancelDrag() }) }, () => !!store.value?.state.drag);
// [CMD-28] Every question and dialog, from the one list of overlays (R-146), on a layer below its component's own.
for (const o of OVERLAYS) if (o.holds) holdScope(scopes, keepsKeys(o.holds), () => !!store.value && o.isOpen(store.value.state));
// A picker holds the keys only while it is drawn; one with nothing to show (its property gone, or
// none for `P`) closes, so it never holds them unseen (ADR 108; Q18's bug: every key lost until a click).
holdWhileShown(scopes, keepsKeys('picker'), { open: () => !!store.value?.state.picker, shown: () => !!store.value?.pickerProps(), close: () => store.value?.closePicker() });
// An inline edit holds the keys from its start, even before its input has the focus, while its row
// is drawn; a row that leaves (deleted on another device; WebKit then sends no focusout) ends it.
const editedRowShown = () => {
  const id = store.value?.state.editingId;
  return !!id && !!store.value && taskShown(store.value.listRows.value, id);
};
holdWhileShown(scopes, keepsKeys('row-editor'), { open: () => !!store.value?.state.editingId, shown: editedRowShown, close: () => store.value?.endRename() });
holdScope(scopes, { layer: 'screen', run: registryKeys((k) => (store.value?.takesKey(k) ? screenKey(store.value, k) : undefined)) }); // [CMD-51]

/** A key the screen takes: queued like every key ([CMD-47]); one that brings the list back gives it the focus (the `shown` watch). */
const screenKey = (s: AppStore, keys: string) => () => {
  s.cursorShown(true); // [UI-31] the keyboard is in use: show where the cursor is
  return s.runKey(keys, typed ?? undefined);
};
/** [CMD-28] B-58: the character the press being handled types on the list (`typesAhead`): a field opened before its turn takes it. */
let typed: string | null = null;

/** [CMD-28] B-95 (D101): a key pressed in a field while characters typed ahead for it wait waits behind them; heard first, before the field's own handlers. */
function onFieldKey(e: KeyboardEvent) {
  if (!isTextField(e.target as Element | null) || !waitBehindTyped({ keys: keyString(e, platform), typed: typedCharacter(e) }, store.value)) return;
  e.preventDefault();
  e.stopPropagation();
}

/** The one key listener (ADR 102): the press in the registry's notation, offered to the scopes. */
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || problems.value.fatal) return; // the control with the focus used it (the editor's Esc, a calendar's keys); [UI-73] the message is all there is
  const keys = keyString(e, platform);
  const inField = isTextField(e.target as Element | null);
  typed = !inField && typesAhead(e.target) ? typedCharacter(e) : null; // a field's letters and a button's Space stay theirs
  const outcome = keys ? scopes.dispatch(keys, { inField }) : 'none';
  if (outcome === 'ran' || waitForField({ keys, typed, outcome }, store.value)) e.preventDefault(); // [CMD-28] B-58
  typed = null;
}

onMounted(async () => {
  try {
    exposeFaultHook(onFault);
    const phrases = devicePhrases(props.host, location.origin); // [SYNC-21]
    const opened = await openStorage(onFault, phrases, askCleared); // [UI-111] a cleared storage asks first
    volatile.value = !opened.lastingStorage;
    await devSeed(opened.adapter);
    const theme = await startTheme(browserThemeHost(document, window), opened.localState);
    const textSize = await startTextSize(browserTextSizeHost(document), opened.localState); // [UI-94]
    followKeyboard(window.visualViewport, document.documentElement, measureShown); // [UI-88] a sheet, a popover above the on-screen keyboard
    const device = await deviceLabel(opened.localState, thisPlatform); // [DATA-09] ADR 091
    store.value = await createAppStore({
      account: syncAccount(opened, phrases, { copy: (text) => navigator.clipboard.writeText(text), reload, signal: browserEraseSignal(), show: (fatal) => (problems.value = withFatal(problems.value, fatal)), eraseWaitMs: devTimings().eraseWaitMs }), // [UI-23] [CMD-53]
      updates: props.updates, // [UI-81]
      keeping: !props.host.keeping || !opened.lastingStorage ? null : browserKeeping(navigator.storage, navigator.permissions, browser), // [UI-40] ADR 148, ADR 168
      notifier: deviceNotifier(props.host, opened.localState), // [UI-106] [UI-108] [UI-107]
      wakes: deviceWakes(props.host), // [UI-108] [UI-113] ADR 208
      ...jobCeilings(opened.adapter, (then) => requestAnimationFrame(then)), localState: opened.localState, newAccount: opened.created, clock, device, platform, theme, textSize, download: saveFile({ finger: pointer.finger, share: () => ('share' in navigator ? navigator : undefined), saveDialog: props.host.macApp ? shellSaveDialog : undefined, download }), onFault,
      textFocused: () => isTextField(document.activeElement), keyGlyphs: keyGlyphs.shown, typeAhead: typeAhead(document, TYPE_AHEAD_WAIT_MS), arrangement: windowArrangement(window, document.documentElement), pointer, history: windowHistory(window), painted: windowPainted(window, props.life.shown, windowTimers), timings: devTimings(), watchMinute: (moved) => void watch(minute.minute, moved), windows: { id: props.life.window, open: props.life.openWindows }, exposeQueue: exposeQueueHold,
    });
    await opened.keep(); // ADR 083: the account is set up (seeded if new), so this device keeps it
    exposeStore(store.value);
    exposeTestReads(store.value.core);
    props.life.onHidden(store.value.pageHidden); // [UI-90] ADR 175: drafts saved, text not yet saved kept
    props.life.onHidden(store.value.pageHiddenForWakes); // [UI-108] ADR 208: a wake asked for as the app goes to the background
    props.life.onShown(store.value.pageShown);
    props.life.onShown(onWindowFocus); // [UI-106] R-457: an app brought back (iOS returns from Settings as a page shown, not a focus)
    window.addEventListener('keydown', onFieldKey, { capture: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('focus', onWindowFocus); // [UI-106] back from the OS's settings: what it says now
    document.addEventListener('focusin', onFocusMoved); // [UI-17] a text field taking or losing the focus pauses or restarts a countdown
    document.addEventListener('focusout', onFocusMoved);
    await focusList();
  } catch (e) {
    logRaw('opening failed', e);
    problems.value = withFatal(problems.value, { kind: 'cannot-open', reason: reasonOf(e) });
  }
});
onBeforeUnmount(() => {
  minute.stop();
  window.removeEventListener('keydown', onFieldKey, { capture: true });
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('focus', onWindowFocus);
  document.removeEventListener('focusin', onFocusMoved);
  document.removeEventListener('focusout', onFocusMoved);
});
/** [UI-106] The window has the focus again, or the page is shown again (R-457): what the OS says now, read once if both come together (`recheck`). */
const onWindowFocus = () => store.value?.recheckNotify();
/** After the focus has settled: on `focusout` the next element doesn't have it yet. */
const onFocusMoved = () => setTimeout(() => store.value?.focusMoved());

// [CMD-32] [UI-83] R-262, R-266: the list or the Trash takes the keys whenever it is shown again, however (a key, a
// control, a screen's ×, the phone's views screen giving way to a view's list: R-253's one fact, `shown`), whenever a
// view opens, and whenever what had them lets go (a question or dialog, a picker, the row editor, task entry:
// `typingOverlayOpen`), or the quick filter opens or closes: opened with a tag shown ([UI-66]) the list keeps the keys, opened
// by F its field takes them. A field that has the focus keeps it (`focusList`): the quick filter's, which brought the
// list forward (review F2 of 2c181e8), or a pane's.
watch(
  () => {
    const s = store.value;
    return s ? [s.shown.value, typingOverlayOpen(s.state), s.state.viewId, !!s.state.quick] : null;
  },
  (now) => (now && !now[1] ? focusList() : undefined),
);

const closeScreen = () => store.value?.closeScreen(); // queued (ADR 127): the list takes the keys once it is back

// ---------------------------------------------------------------- dragging ([UI-18], [UI-19])

const { startDrag, cancelDrag } = useListDrag(() => store.value, () => list.value, focusList);

</script>

<template>
  <div v-if="volatile || problems.banner" class="banners">
    <div v-if="problems.banner" class="banner" role="alert">{{ BANNER_TEXT.runtime }}</div>
    <div v-if="volatile" class="banner" role="alert">{{ BANNER_TEXT.volatile }}</div>
  </div>
  <FatalMessage v-if="problems.fatal" :text="FATAL_TEXT[problems.fatal.kind]" :reason="problems.fatal.reason" :reload="FATAL_RELOADS[problems.fatal.kind]" @reload="reload" />
  <!-- [UI-81] The update banner above everything, pushing it down; the shell takes the rest (it hides its overflow, so it shrinks). -->
  <ClearedStorage v-else-if="cleared" :text="cleared.text" :reopens="!!cleared.reopen" @reopen="cleared.reopen?.()" @start-over="cleared.startOver()" />
  <div v-else-if="store" class="frame">
  <UpdateBanner v-if="store.state.update === 'waiting'" :text="UPDATE_READY" />
  <div ref="shownArea" class="shown-area" aria-hidden="true" />
  <AppShell :phone-top="store.phoneTop.value">
    <template #sidebar>
      <Sidebar
        :builtin="store.sidebar.value.builtin"
        :groups="store.sidebar.value.groups"
        :active-id="store.sidebar.value.activeId"
        :sync="store.sync.shown.value"
        :drop="store.dragView.value?.sidebar"
        @select="(id) => store!.openFromSidebar(id)"
        :trash-count="store.state.trash.items.length"
        :screen="store.sidebar.value.screen"
        :menu="store.viewMenu.value"
        :menu-open="store.state.menu === 'view'"
        @menu="(open) => store!.menuShown('view', open)"
        @context="(id) => store!.onViewContext(id)"
        @command="(id) => store!.runViewMenu(id)"
      />
    </template>

    <ViewEditor
      v-if="store.state.screen === 'editor' && store.state.editor && store.schema.value"
      :key="store.state.editor.key"
      :mode="store.state.editor.viewId ? 'edit' : 'new'"
      :session="store.editorSession.value!"
      :ctx="store.schema.value.filter"
      :compile="store.schema.value.compile"
      :preview="store.state.editor.preview"
      :check="store.state.editor.check"
      :chip-options="store.chipOptions.value"
      :tags="store.tagNames.value"
      :error="store.state.editor.error"
      :leaving="store.state.editor.leaving ? store.state.editor.session.openedName : null"
      @stay="store.editorLeave.stay()"
      @discard="store.editorLeave.discard()"
      @save="store.saveView()"
      @cancel="closeScreen"
    />
    <SettingsScreen
      v-else-if="store.state.screen === 'settings'"
      :section="store.state.settings.section"
      :phone-screen="store.state.phone ? store.state.settings.phoneScreen : null"
      :week-start="store.weekStart.value"
      :workdays="store.workdays.value"
      :time-format="store.timeFormat.value"
      :morning-time="store.morningTime.value"
      :notify="store.notifyShown.value"
      :wakes="store.wakeLines.value"
      @copy-wakes="store.copyWakeLog()"
      :theme="store.themePreference.value"
      :text-size="store.textSize.value"
      :device-name="store.state.settings.device"
      :device-error="store.state.settings.deviceError"
      :device-focus="store.state.settings.deviceFocus"
      @device-name="(n) => store!.settings.actions.deviceName(n)"
      @device-name-reset="store.settings.actions.deviceNameReset()"
      @section="(k) => store!.openSettings(k)"
      :keep="store.settings.keep.value"
      :version="versionText(BUILD)"
      :views="store.settings.views.value"
      :selected-view-id="store.state.settings.selectedViewId"
      @view-select="(id) => store!.settings.selectView(id)"
      :tags="store.state.tags"
      :selected-tag="store.state.settings.selectedTag"
      :tag-views="store.state.settings.tagViews"
      :tag-error="store.state.settings.tagError"
      :relay="store.state.sync.relay"
      :sync="store.sync.shown.value"
      :account-id="store.sync.accountId"
      @copy-owner-id="store.sync.actions.copyOwnerId()"
      :paused="store.state.sync.paused"
      @tag-select="(t) => store!.settings.tagActions.select(t)"
      @tag-rename="(f, t, m) => store!.settings.tagActions.rename(f, t, m)"
    >
      <template #properties>
        <PropertySettings
          :properties="store.settings.editableProperties.value"
          :selected-id="store.state.settings.selectedProperty"
          :selected-builtin="store.state.settings.selectedBuiltin"
          :builtin-chip-notes="store.settings.builtinChipNotes.value"
          :usage="store.state.settings.usage"
          :preview="store.state.settings.preview"
          :key-error="store.state.settings.keyError"
          :key-confirm="store.state.settings.keyConfirm"
          :builtin-inherited="store.settings.builtinInherited.value"
          :builtin-chips="store.settings.builtinChips.value"
          @select="(id) => store!.settings.actions.select(id)"
          @select-builtin="(f) => store!.settings.actions.selectBuiltin(f)"
          @rename="(id, n) => store!.settings.actions.rename(id, n)"
          @rename-confirm="(id, n) => store!.settings.actions.rename(id, n, true)"
          @rename-cancel="store!.settings.actions.cancelKeyTakeover()"
          @preview-type="(id, t) => store!.settings.actions.previewType(id, t)"
        />
      </template>
    </SettingsScreen>
    <HelpScreen v-else-if="store.state.screen === 'help'" :page="store.state.helpPage" :mac-app="host.macApp" @page="(k) => store!.openHelp(k)">
      <CreatingTasksHelp v-if="store.state.helpPage === 'creating'" :today="store.state.today" :week-start="store.weekStart.value" :time-format="store.timeFormat.value" />
      <FilterSyntaxHelp v-else-if="store.state.helpPage === 'syntax'" :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
      <RemovingHelp v-else-if="store.state.helpPage === 'removing'" /><!-- [UI-112] its tab only in the Mac app -->
      <ShortcutsHelp v-else :groups="store.shortcutGroups.value" />
    </HelpScreen>
    <TrashScreen
      v-else-if="store.state.screen === 'trash'"
      ref="trash"
      :rows="store.trashRows.value"
      :selected="store.state.trash.selected"
      :commands="store.trashCommands.value"
      :menu-open="store.state.menu === 'trash'"
      @menu="(open) => store!.menuShown('trash', open)"
      @select="(id) => store!.trashActions.select(id)"
      :before-menu="(id) => store!.trashActions.menuReady(id)"
    />
    <template v-else>
    <ViewHeader
      v-if="store.header.value"
      :title="store.header.value.title"
      :icon="store.header.value.icon"
      :tone="store.header.value.tone"
      :filled="store.header.value.filled" :back="store.state.phone" :new-task="store.header.value.newTask === 'header'"
      :date="store.header.value.date" :count="store.header.value.count"
      :filter-summary="store.header.value.summary" :problem="store.header.value.problem"
      :selected="store.state.selection.length"
      :quick-on="store.state.quick !== null"
      :menu="store.viewScreenMenu.value" :menu-open="store.state.menu === 'list'" :selecting="store.state.selecting" :sync="store.sync.shown.value"
      @command="(id) => store!.run(id)" @menu="(open) => store!.menuShown('list', open)"
    />
    <ViewNotice
      v-if="store.viewNotice.value"
      v-bind="store.viewNotice.value"
    />
    <QuickFilterBar
      v-if="store.state.quick"
      :text="store.state.quick.text"
      :count="store.countText.value"
      :note="store.state.quick.note"
      :why="store.state.quick.why"
      :can-save="store.state.quick.applied !== null"
      :focus-key="store.state.quick.focus"
      @input="(t) => store!.quick.type(t)"
      @close="store.quick.close()"
      @down="list?.focus()"
    />
    <TaskList
      ref="list"
      :label="store.header.value?.title ?? 'Tasks'"
      :rows="store.listRows.value"
      :pending="store.listPending.value"
      :data="store.rowData.value"
      :selection="store.state.selection"
      :active-id="store.state.activeId"
      :editing-id="store.state.editingId"
      :edit-own="store.editOwn.value"
      :edit-text="store.state.editText"
      :lingering="store.state.lingering"
      :held="store.heldIds.value"
      :linger-ms="store.lingerMs"
      :made="store.state.made ? { id: store.state.made, ms: MADE_MARK_MS } : null"
      :double-click-ms="store.doubleClickMs"
      :drag="store.dragView.value?.list"
      @select="(id, mode) => store!.select(id, mode)"
      @end-rename="store.endRename()"
      @open="(id) => store!.openRow(id)"
      @range="(ids) => store!.rowsInView(ids)"
      @drag-start="startDrag"
      :menu="store.contextMenu.value"
      :hide-cursor="!store.state.showCursor"
      @pointer="store.cursorShown(false)"
      :phone="store.state.phone"
      :finger="store.state.finger"
      :selecting="store.state.selecting"
      :entry="store.entryRow.value"
      :quick="store.quickEntry.value"
      @entry-submit="(title, values) => store!.entry.submit(title, values)"
      @entry-indent="store.entry.indent()"
      @entry-outdent="store.entry.outdent()"
      @entry-end="(title, values) => store!.entry.end(title, values)"
      @context="(key) => store!.onRowContext(key)"
      :before-menu="(key) => store!.rowMenuReady(key)"
      @command="(id) => store!.run(id)"
      :menu-open="store.state.menu === 'row'"
      @menu="(open) => store!.menuShown('row', open)"
    >
      <template #after>
        <!-- the desktop's; the phone has its floating + (review F3 of 6f2a6ff) -->
        <CommandButton v-if="!store.state.phone" v-slot="{ label }" command="task.new" class="new-task"><Icon name="plus" :size="16" />{{ label }}</CommandButton>
        <!-- [UI-23] ADR 139 decision 5: while the account holds no tasks and this device doesn't sync. -->
        <JoinHint v-if="!store.state.sync.holdsTasks && !store.state.sync.relay" />
      </template>
    </TaskList>
    <!-- [UI-85] D96: the selection mode's bar, in the floating +'s place: across the bottom on the phone, at the bottom of the list's column elsewhere (review F1 of 6726dcc) -->
    <SelectionBar
      v-if="store.state.selecting" :text="selectedTasksText(store.state.selection.length)" :items="store.selectionBar.value" :none="store.state.selection.length === 0" :in-column="!store.state.phone"
      @command="(id) => store!.runSelectionBar(id)"
    />
    <!-- [UI-96] [UI-25] the floating + under a finger, at every size (on the phone the quick-add sheet) -->
    <FloatingAdd v-if="store.header.value?.newTask === 'floating'" :in-column="!store.state.phone" />
    </template>

    <template #detail>
      <BulkPane
        v-if="store.pane.value?.kind === 'bulk'"
        :count="store.pane.value.bulk.count"
        :dates="store.pane.value.bulk.dates"
        :tags="store.pane.value.bulk.tags"
        :today="store.state.today"
        :properties="store.pane.value.bulk.properties"
        :all-done="store.pane.value.bulk.allDone"
        :ids="store.pane.value.bulk.ids"
        :live="store.pane.value.bulk.live"
        :flags="store.pane.value.bulk.flags"
        :phone="store.state.phone"
      />
      <DetailPane
        v-else-if="store.pane.value?.kind === 'detail'"
        :task="store.pane.value.detail.task"
        :live="store.pane.value.detail.live"
        :breadcrumb="store.pane.value.detail.breadcrumb"
        :properties="store.pane.value.detail.properties"
        :today="store.state.today"
        :phone="store.state.phone" :menu="store.taskScreenMenu.value" :menu-open="store.state.menu === 'task'"
        @edit-fields="store.openSettings('properties')"
        @command="(id) => store!.run(id)" @menu="(open) => store!.menuShown('task', open)"
      />
      <HelpPane
        v-else-if="store.pane.value?.kind === 'syntax'"
        title="Filter syntax" lead="For view filters and the quick filter." :phone="store.state.phone"
      >
        <FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
      </HelpPane>
    </template>
  </AppShell>
  </div>

  <template v-if="store && store.state.picker && store.pickerProps()">
    <PickerDialog
      :key="`${store.state.picker.kind}:${store.state.picker.property ?? ''}`"
      v-bind="store.pickerProps()!"
      :phone="store.state.phone"
      @pick="(v) => store!.onPick(v)"
      @close="store.closePicker()"
    />
  </template>
  <ConfirmDialog
    v-if="store?.state.ask"
    :title="store.state.ask.title"
    :message="store.state.ask.message"
    :choices="[
      { value: 'only-this', label: store.state.ask.only, key: 'O' },
      { value: 'all', label: store.state.ask.all, default: true },
    ]"
    @choose="(v) => store!.answerAsk(v as 'all' | 'only-this')"
    @cancel="store!.answerAsk(null)"
  />
  <!-- [UI-93] Before erasing this device's data (ADR 176), and [UI-79] before removing sync (ADR 145): Cancel has the focus. -->
  <ConfirmDialog v-if="store?.state.eraseAsk" v-bind="store.erase.question.value" @choose="store!.erase.actions.erase()" @cancel="store!.erase.actions.cancel()" />
  <ConfirmDialog
    v-if="store?.state.sync.removeAsk"
    :title="REMOVE_SYNC_QUESTION.title"
    :message="REMOVE_SYNC_QUESTION.message"
    :choices="[{ value: 'remove', label: REMOVE_SYNC_QUESTION.remove, key: 'R', danger: true }]"
    @choose="store!.sync.actions.removeSync()"
    @cancel="store!.sync.actions.keepSyncing()"
  />
  <RepeatBuilder
    v-if="store && repeatBuilder"
    v-bind="repeatBuilder"
    @controls="(c) => store!.repeatBuilder.setControls(c)"
    @text="(t) => store!.repeatBuilder.setText(t)"
    @submit="store!.repeatBuilder.submit()"
    @back="store!.repeatBuilder.back()"
  />
  <TextSizePanel v-if="store?.state.textSizePanel" :size="store.textSize.value" :chosen="store.textSizeChosen.value" @close="store!.settings.actions.closeTextSize()" />
  <AddDeviceDialog
    v-if="store?.state.sync.addDevice && store.sync.deviceCode.value"
    :phone="store.state.phone"
    :page="store.state.sync.addDevice" :text="store.sync.deviceCode.value" :phrase="store.sync.phrase" :relay="store.state.sync.relay ?? ''"
    @show-code="store!.sync.actions.showCode()" @toggle-words="store!.sync.actions.toggleWords()" @close="store!.sync.actions.closeAddDevice()"
    @copy="store!.sync.actions.copyJoinText()"
  />
  <SyncDialog
    v-if="store?.state.sync.dialog"
    :phone="store.state.phone"
    :page="store.state.sync.dialog.page" :phrase="store.sync.phrase" :tasks="store.state.sync.dialog.tasks" :error="store.state.sync.dialog.error" :camera="camera"
    @choose="(way) => store!.sync.actions.choose(way)" @back="store!.sync.actions.back()" @continue="(relay) => store!.sync.actions.checkRelay(relay)"
    @start="(relay) => store!.sync.actions.start(relay)" @join="(phrase, relay) => store!.sync.actions.join(phrase, relay)"
    @copy="store!.sync.actions.copyPhrase()"
  />
  <DragOverlay v-if="store?.dragView.value" :ghost="store.dragView.value.ghost" :callout="store.dragView.value.callout" :hint="store.dragView.value.hint" />
  <!-- [EXP-10] ADR 182: a long command says what it does; it takes "Working…"'s place, and adds its 30 s words. -->
  <WorkingDialog v-if="busy.dialog" :text="busy.dialog.text" :note="busy.dialog.note" :long="busy.dialog.long" />
  <Toast
    v-if="store"
    :message="store.state.toast?.message"
    :undo-version="store.state.toast?.undoVersion"
    :busy="busy.toast"
    @hold="store.toastHold"
  />
</template>

<style scoped>
.frame {
  display: flex;
  flex: 1; /* on the phone, the room the banners leave */
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.banners {
  position: fixed;
  top: var(--safe-top); /* [UI-88] under the status bar and the notch */
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: var(--layer-banner);
}

/* [UI-88] On the phone a storage banner pushes the screen down, as the update banner does ([UI-81]): over it, it would
   cover the bar's "‹" (D74) */
[data-arrangement='phone'] .banners {
  position: static;
  transform: none;
}

.banner {
  padding: 6px 14px;
  border-bottom-left-radius: var(--radius-control);
  border-bottom-right-radius: var(--radius-control);
  background: var(--red);
  color: var(--bg);
  font-size: var(--text-note);
}

.new-task {
  display: flex;
  align-items: center;
  gap: var(--row-gap);
  min-height: var(--row-h);
  margin-top: 6px;
  padding: 0 0 0 var(--row-check);
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}
</style>
