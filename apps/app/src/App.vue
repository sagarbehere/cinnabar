<script setup lang="ts">
import {
  AppShell,
  BulkPane,
  ClearedStorage,
  CreatingTasksHelp,
  FatalMessage,
  DetailPane,
  FilterSyntaxHelp,
  HelpPane,
  HelpScreen,
  TrashScreen,
  helpKeysFor,
  KEY_GLYPHS,
  KEY_NOTATION,
  KEY_OF,
  DANGER_OF,
  TITLE_OF,
  RemovingHelp,
  DiagnosticsHelp,
  ShortcutsHelp,
  Sidebar,
  UpdateBanner,
  ViewEditor,
  bindKeys,
  browserCamera,
  createMinute,
  MINUTE,
  windowPainted,
  windowTimers,
  browserTextSizeHost,
  browserThemeHost,
  createKeyScopes,
  holdScope,
  holdWhileShown,
  isTextField,
  taskShown,
  keepsKeys,
  KEY_SCOPES,
  keyString,
  provideToastHost,
  registryKeys,
  RUN_COMMAND,
  startTextSize,
  startTheme,
  typedCharacter,
  TYPE_AHEAD_WAIT_MS,
} from '@cinnabar/ui';
import {
  BANNER_TEXT,
  deviceLabel,
  DRAG_KEYS,
  FATAL_RELOADS,
  FATAL_TEXT,
  FILTER_HELP,
  FILTER_HELP_NOTES,
  instantMs,
  keyPlatform,
  platformName,
  UPDATE_READY,
  touchFirst,
} from '@cinnabar/core';
import { FAULT_LOG } from './fault-log';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import {
  devClock,
  devSeed,
  devTimings,
  exposeFaultHook,
  jobCeilings,
  exposeQueueHold,
  exposeStore,
  exposeTestReads,
} from './dev';
import { failureWords } from '@cinnabar/storage/failure-words';
import { afterFault, logRaw, NO_PROBLEMS, withFatal, type Problems } from './errors';
import { devicePhrases } from './account-key';
import { createClearedQuestion } from './cleared-question';
import { deviceNotifier } from './tauri-notifier';
import { deviceWakes } from './tauri-wakes';
import { devWakes } from './dev-wakes';
import { deviceStuckReload } from './stuck-reload';
import { BUILD } from './build-info';
import { versionText } from '@cinnabar/core/app-info';
import { browserFacts, browserKeeping } from './keep-data';
import type { AppUpdates } from './service-worker';
import type { Host } from './host';
import { browserEraseSignal, openStorage, syncAccount } from './storage';
import { typingOverlayOpen, OVERLAYS } from './state/overlays';
import { createAppStore, type AppStore } from './store';
import { useListDrag, useSidebarDrag } from './list-drag';
import AppDialogs from './AppDialogs.vue';
import AppListScreen from './AppListScreen.vue';
import AppSettings from './AppSettings.vue';
import type { PageLife } from './page-life';
import { download, saveFile, shellSaveDialog } from './download';
import { typeAhead, typesAhead, waitBehindTyped, waitForField } from './type-ahead';
import { deviceResumeProbe, deviceTrace } from './resume-probe';
import { hazedTop, markHazedTop, windowArrangement, windowPointer } from './arrangement';
import { windowKeyGlyphs } from './input-mode';
import { windowHistory } from './history';
import { followKeyboard, shownRoom } from './keyboard';

/** [UI-81] The service worker's new versions (`main.ts`); null in a native app. */
const props = defineProps<{ host: Host; updates: AppUpdates | null; life: PageLife }>();
const store = shallowRef<AppStore | null>(null);
/** [UI-73] No database to use, or a storage error while running (ADR 052). */
const problems = ref<Problems>(NO_PROBLEMS);
function onFault(fault: StorageFault | null) {
  if (fault) logRaw(FAULT_LOG, fault.kind, fault.detail); // the raw error, for the console only
  problems.value = afterFault(problems.value, fault);
}
const { shown: cleared, ask: askCleared } = createClearedQuestion(); // [UI-111] ADR 211: asked while the start waits for its answer
/** The browser gave no persistent storage (e.g. a private window): data lives only in memory. */
const volatile = ref(false);
const listScreen = ref<InstanceType<typeof AppListScreen>>();
/** The view's task list, while its screen is shown. */
const list = () => listScreen.value?.list();
const trash = ref<InstanceType<typeof TrashScreen>>();
// R-138, R-214: the browser read once; the device's name, its keys and the Safari tab ([UI-40]) all come from it.
const userAgent = navigator.userAgent;
const thisPlatform = platformName(userAgent, navigator.maxTouchPoints);
const camera = props.host.scanner ? browserCamera(window) : null; // [UI-23] ADR 171: Join's scanner, where the host offers one
const platform = keyPlatform(thisPlatform);
// [UI-86] Whether key glyphs show, from the last input: none after a touch, until a key.
const keyGlyphs = windowKeyGlyphs(window);
const pointer = windowPointer(window, document.documentElement); // [UI-32] [UI-66] a finger's sizes; a row's tags as text (B-78)
const browser = browserFacts({ standalone: (navigator as { standalone?: boolean }).standalone }, window, {
  platform: thisPlatform,
  userAgent,
}); // [UI-40] [UI-88]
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
/** [UI-108] [UI-113] ADR 208: iOS's background wakes and their log, through the shell; a dev build's `?wakes=memory`, one kept in memory. */
const wakeShell = deviceWakes(props.host) ?? devWakes(() => instantMs(clock.now()));

const focusList = async () => {
  await nextTick();
  const s = store.value;
  if (!s || typingOverlayOpen(s.state) || isTextField(document.activeElement)) return; // R-266: something else has the keys (a dialog, a picker, a field in a pane)
  const shown = s.shown.value;
  if (shown === 'trash')
    trash.value?.focus(); // [CMD-32] its keys go to it
  else if (shown === 'list') list()?.focus(); // [UI-83] not the list under the phone's views screen (R-253)
};

// [CMD-28] ADR 102: the scopes that have the keyboard, innermost first by layer. Besides these, a
// right-click menu holds its own while open. A dialog, picker or question handles its own keys, Esc
// included: an Esc that closes a picker must not also close the pane behind it.
const scopes = createKeyScopes((error) => store.value?.showProblem(error, 'A key')); // [UI-73] R-121
provide(KEY_SCOPES, scopes);
holdScope(
  scopes,
  {
    layer: 'drag',
    modal: true,
    inFields: true,
    // [UI-115] a view's or a group's drag in the sidebar too, whichever is under way
    run: bindKeys(DRAG_KEYS, {
      cancel: () => () => (store.value?.state.sidebarDrag ? cancelSidebarDrag() : cancelDrag()),
    }),
  },
  () => !!store.value?.state.drag || !!store.value?.state.sidebarDrag,
);
// [CMD-28] Every question and dialog, from the one list of overlays (R-146), on a layer below its component's own.
for (const o of OVERLAYS)
  if (o.holds) holdScope(scopes, keepsKeys(o.holds), () => !!store.value && o.isOpen(store.value.state));
// A picker holds the keys only while it is drawn; one with nothing to show (its property gone, or
// none for `P`) closes, so it never holds them unseen (ADR 108; Q18's bug: every key lost until a click).
holdWhileShown(scopes, keepsKeys('picker'), {
  open: () => !!store.value?.state.picker,
  shown: () => !!store.value?.pickerProps(),
  close: () => store.value?.closePicker(),
});
// An inline edit holds the keys from its start, even before its input has the focus, while its row
// is drawn; a row that leaves (deleted on another device; WebKit then sends no focusout) ends it.
const editedRowShown = () => {
  const id = store.value?.state.editingId;
  return !!id && !!store.value && taskShown(store.value.listRows.value, id);
};
holdWhileShown(scopes, keepsKeys('row-editor'), {
  open: () => !!store.value?.state.editingId,
  shown: editedRowShown,
  close: () => store.value?.endRename(),
});
holdScope(scopes, {
  layer: 'screen',
  run: registryKeys((k) => (store.value?.takesKey(k) ? screenKey(store.value, k) : undefined)),
}); // [CMD-51]

/** A key the screen takes: queued like every key ([CMD-47]); one that brings the list back gives it the focus (the `shown` watch). */
const screenKey = (s: AppStore, keys: string) => () => {
  s.cursorShown(true); // [UI-31] the keyboard is in use: show where the cursor is
  return s.runKey(keys, typed ?? undefined);
};
/** [CMD-28] B-58: the character the press being handled types on the list (`typesAhead`): a field opened before its turn takes it. */
let typed: string | null = null;

/** [CMD-28] B-95 (D101): a key pressed in a field while characters typed ahead for it wait waits behind them; heard first, before the field's own handlers. */
function onFieldKey(e: KeyboardEvent) {
  if (
    !isTextField(e.target as Element | null) ||
    !waitBehindTyped({ keys: keyString(e, platform), typed: typedCharacter(e) }, store.value)
  )
    return;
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
    // [UI-113] ADR 232 decision 2: the start's line first, before the storage opens, so a start that stalls there shows
    wakeShell?.started().catch((e: unknown) => logRaw('the diagnostic log', e));
    const phrases = devicePhrases(props.host, location.origin); // [SYNC-21]
    const opened = await openStorage(onFault, phrases, askCleared, props.host.oneWindow); // [UI-111] a cleared storage asks first
    volatile.value = !opened.lastingStorage;
    await devSeed(opened.adapter);
    store.value = await startStore(opened, phrases);
    // [UI-113] ADR 233: a database stuck after a long hide, reloaded when nothing would be lost; registered before
    // `followPage`'s `pageShown`, so the showing's own "Forget what was kept" comes after its mark: not a job queued
    // before it. Its write, when it makes one (text was kept at the hide), is among the unconfirmed writes all the same;
    // with nothing kept it writes nothing (`keepTyping`)
    deviceStuckReload(opened, {
      wakes: deviceWakes(props.host),
      guards: store.value.reloadGuards,
      lastInput: keyGlyphs.lastInput,
      life: props.life,
      reload,
    });
    await opened.keep(); // ADR 083: the account is set up (seeded if new), so this device keeps it
    exposeStore(store.value);
    exposeTestReads(store.value.core);
    followPage(store.value);
    await focusList();
  } catch (e) {
    logRaw('opening failed', e);
    problems.value = withFatal(problems.value, { kind: 'cannot-open', reason: failureWords(e) });
  }
});
/** The store, once the storage is open: this device's theme, text size and name read first. */
async function startStore(opened: Awaited<ReturnType<typeof openStorage>>, phrases: ReturnType<typeof devicePhrases>) {
  const theme = await startTheme(browserThemeHost(document, window), opened.localState);
  const textSize = await startTextSize(browserTextSizeHost(document), opened.localState); // [UI-94]
  followKeyboard(window.visualViewport, document.documentElement, measureShown); // [UI-88] a sheet, a popover above the on-screen keyboard
  const device = await deviceLabel(opened.localState, thisPlatform); // [DATA-09] ADR 091
  const wakes = wakeShell;
  const probe = deviceResumeProbe(opened, deviceWakes(props.host), props.life); // [UI-113] ADR 224: the first seconds after the page is shown again, traced
  if (probe) props.life.onShown(probe);
  return createAppStore({
    account: syncAccount(opened, phrases, {
      copy: (text) => navigator.clipboard.writeText(text),
      reload,
      signal: browserEraseSignal(),
      show: (fatal) => (problems.value = withFatal(problems.value, fatal)),
      eraseWaitMs: devTimings().eraseWaitMs,
    }), // [UI-23] [CMD-53]
    updates: props.updates, // [UI-81]
    keeping:
      !props.host.keeping || !opened.lastingStorage
        ? null
        : browserKeeping(navigator.storage, navigator.permissions, browser), // [UI-40] ADR 148, ADR 168
    notifier: deviceNotifier(props.host, opened.localState), // [UI-106] [UI-108] [UI-107]
    wakes, // [UI-108] [UI-113] ADR 208
    version: versionText(BUILD), // [UI-113] ADR 232 decision 2: the diagnostics' header
    trace: deviceTrace, // [UI-113] ADR 224's amendment: a slow job's stages
    storage: opened.adapter,
    ...jobCeilings((then) => requestAnimationFrame(then)), // ADR 186, ADR 226: a listener on the store's measure
    localState: opened.localState,
    newAccount: opened.created,
    clock,
    device,
    platform,
    theme,
    textSize,
    download: saveFile({
      finger: pointer.finger,
      share: () => ('share' in navigator ? navigator : undefined),
      saveDialog: props.host.saveDialog ? shellSaveDialog : undefined,
      download,
    }),
    onFault,
    textFocused: () => isTextField(document.activeElement),
    keyGlyphs: keyGlyphs.shown,
    typeAhead: typeAhead(document, TYPE_AHEAD_WAIT_MS),
    arrangement: windowArrangement(window, document.documentElement),
    pointer,
    history: windowHistory(window),
    painted: windowPainted(window, props.life.shown, windowTimers),
    timings: devTimings(),
    watchMinute: (moved) => void watch(minute.minute, moved),
    windows: { id: props.life.window, open: props.life.openWindows },
    exposeQueue: exposeQueueHold,
  });
}
/** What the app follows of the page and the window once its store is up (the window's listeners go in `onBeforeUnmount`). */
function followPage(s: AppStore) {
  props.life.onHidden(s.pageHidden); // [UI-90] ADR 175: drafts saved, text not yet saved kept
  props.life.onHidden(s.pageHiddenForWakes); // [UI-108] ADR 208: a wake asked for as the app goes to the background
  props.life.onShown(s.pageShown);
  props.life.onShown(onWindowFocus); // [UI-106] R-457: an app brought back (iOS returns from Settings as a page shown, not a focus)
  window.addEventListener('keydown', onFieldKey, { capture: true });
  window.addEventListener('keydown', onKey);
  window.addEventListener('focus', onWindowFocus); // [UI-106] back from the OS's settings: what it says now
  document.addEventListener('focusin', onFocusMoved); // [UI-17] a text field taking or losing the focus pauses or restarts a countdown
  document.addEventListener('focusout', onFocusMoved);
}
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

const { startDrag, cancelDrag } = useListDrag(() => store.value, list, focusList);
const sidebar = ref<InstanceType<typeof Sidebar>>();
const { startSidebarDrag, cancelSidebarDrag } = useSidebarDrag(
  () => store.value,
  () => sidebar.value,
); // [UI-115]
</script>

<template>
  <div v-if="volatile || problems.banner" class="banners">
    <div v-if="problems.banner" class="banner" role="alert">{{ BANNER_TEXT.runtime }}</div>
    <div v-if="volatile" class="banner" role="alert">{{ BANNER_TEXT.volatile }}</div>
  </div>
  <FatalMessage
    v-if="problems.fatal"
    :text="FATAL_TEXT[problems.fatal.kind]"
    :reason="problems.fatal.reason"
    :reload="FATAL_RELOADS[problems.fatal.kind]"
    @reload="reload"
  />
  <ClearedStorage
    v-else-if="cleared"
    :text="cleared.text"
    :reopens="!!cleared.reopen"
    @reopen="cleared.reopen?.()"
    @start-over="cleared.startOver()"
  />
  <!-- [UI-81] The update banner above everything, pushing it down; the shell takes the rest (it hides its overflow, so it shrinks). -->
  <div v-else-if="store" class="frame">
    <UpdateBanner v-if="store.state.update === 'waiting'" :text="UPDATE_READY" />
    <div ref="shownArea" class="shown-area" aria-hidden="true" />
    <AppShell :phone-top="store.phoneTop.value">
      <template #sidebar>
        <Sidebar
          ref="sidebar"
          :builtin="store.sidebar.value.builtin"
          :groups="store.sidebar.value.groups"
          :active-id="store.sidebar.value.activeId"
          :sync="store.sync.shown.value"
          :drop="store.dragView.value?.sidebar"
          :drags="!touchFirst(store.state)"
          :arrange="store.sidebarDragView.value?.mark"
          @drag-start="startSidebarDrag"
          @select="(id) => store!.openFromSidebar(id)"
          :trash-count="store.state.trash.items.length"
          :screen="store.sidebar.value.screen"
          :menu="store.viewMenu.value"
          :menu-open="store.state.menu === 'view'"
          @menu="(open) => store!.menuShown('view', open)"
          @context="(id) => store!.onViewContext(id)"
          @group-context="(id) => store!.onGroupContext(id)"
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
      <AppSettings v-else-if="store.state.screen === 'settings'" :store="store" />
      <HelpScreen
        v-else-if="store.state.screen === 'help'"
        :page="store.state.helpPage"
        :removing-help="host.removingHelp"
        :diagnostics="store.diagnostics.value !== null"
        @page="(k) => store!.openHelp(k)"
      >
        <CreatingTasksHelp
          v-if="store.state.helpPage === 'creating'"
          :today="store.state.today"
          :week-start="store.weekStart.value"
          :time-format="store.timeFormat.value"
        />
        <FilterSyntaxHelp
          v-else-if="store.state.helpPage === 'syntax'"
          :sections="FILTER_HELP"
          :notes="FILTER_HELP_NOTES"
        />
        <RemovingHelp v-else-if="store.state.helpPage === 'removing'" /><!-- [UI-112] its tab only in the Mac app -->
        <DiagnosticsHelp
          v-else-if="store.state.helpPage === 'diagnostics' && store.diagnostics.value"
          :log="store.diagnostics.value"
          :detailed="store.state.detailedTiming"
          @copy="store.copyWakeLog()"
          @clear="store.clearWakeLog()"
        /><!-- [UI-116] its tab only where the log is written -->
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
      <AppListScreen v-else ref="listScreen" :store="store" @drag-start="startDrag" />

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
          :phone="store.state.phone"
          :menu="store.taskScreenMenu.value"
          :menu-open="store.state.menu === 'task'"
          @edit-fields="store.openSettings('properties')"
          @command="(id) => store!.run(id)"
          @menu="(open) => store!.menuShown('task', open)"
        />
        <HelpPane
          v-else-if="store.pane.value?.kind === 'syntax'"
          title="Filter syntax"
          lead="For view filters and the quick filter."
          :phone="store.state.phone"
        >
          <FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
        </HelpPane>
      </template>
    </AppShell>
  </div>

  <AppDialogs v-if="store" :store="store" :camera="camera" />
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
</style>
