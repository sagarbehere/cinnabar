<script setup lang="ts">
import {
  AddDeviceDialog, AppShell, BulkPane, CommandButton, ConfirmDialog, CreatingTasksHelp, DetailPane, DragOverlay, FilterSyntaxHelp, HelpPane, HelpScreen, Icon, TrashScreen, KEY_OF, keyOfFor, DANGER_OF, TITLE_OF, PickerDialog, PropertySettings, JoinHint, QuickFilterBar, SettingsScreen, ShortcutsHelp, Sidebar, SyncDialog, TaskList, Toast, UpdateBanner, ViewEditor, ViewHeader, ViewNotice,
  bindKeys, browserThemeHost, CALLOUT_OFFSET, createKeyScopes, DOWNLOAD_URL_MS, holdScope, holdWhileShown, isTextField, keepsKeys, KEY_SCOPES, keyString, registryKeys, RUN_COMMAND, startTheme,
} from '@cinnabar/ui';
import { BANNER_TEXT, deviceLabel, DRAG_KEYS, FATAL_TEXT, FILTER_HELP, FILTER_HELP_NOTES, keyPlatform, platformName, REMOVE_SYNC_QUESTION, UPDATE_READY, type Changed, type RowEdit } from '@cinnabar/core';
import { FAULT_LOG } from './fault-log';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import { devClock, devSeed, devTimings, exposeFaultHook, exposeQueueHold, exposeStore, exposeTestReads } from './dev';
import { afterFault, logRaw, NO_PROBLEMS, type Problems } from './errors';
import { devicePhrases } from './account-key';
import { isTauri } from './platform';
import { browserKeeping } from './keep-data';
import { BUILD } from './build-info';
import { versionText } from '@cinnabar/core/app-info';
import type { AppUpdates } from './service-worker';
import { openStorage, syncAccount } from './storage';
import { OVERLAYS } from './state/overlays';
import { createAppStore, type AppStore } from './store';
import { watchToday } from './today';

/** [UI-81] The service worker's new versions (`main.ts`); null in the desktop app. */
const props = defineProps<{ updates: AppUpdates | null }>();
const store = shallowRef<AppStore | null>(null);
/** [UI-73] No database to use, or a storage error while running (ADR 052). */
const problems = ref<Problems>(NO_PROBLEMS);
function onFault(fault: StorageFault | null) {
  if (fault) logRaw(FAULT_LOG, fault.kind, fault.detail); // the raw error, for the console only
  problems.value = afterFault(problems.value, fault);
}
/** The browser gave no persistent storage (e.g. a private window): data lives only in memory. */
const volatile = ref(false);
const list = ref<InstanceType<typeof TaskList>>();
const trash = ref<InstanceType<typeof TrashScreen>>();
// R-138: the browser read once; the device's name and its keys both come from it.
const thisPlatform = platformName(navigator.userAgent, navigator.maxTouchPoints);
const platform = keyPlatform(thisPlatform);
// [UI-61] Tooltips show each control's key, from the command registry; a control runs its command here (ADR 101).
provide(KEY_OF, keyOfFor((id) => store.value?.keyOf(id), platform));
provide(RUN_COMMAND, (command, how) => store.value?.runControl(command, how));
provide(DANGER_OF, (id) => store.value?.dangerOf(id) ?? false);
provide(TITLE_OF, (id) => store.value?.titleOf(id) ?? id);

const focusList = async () => {
  await nextTick();
  if (store.value?.state.screen === 'trash') trash.value?.focus(); // [CMD-32] its keys go to it
  else list.value?.focus();
};

// [CMD-28] ADR 102: the scopes that have the keyboard, innermost first by layer. Besides these, a
// right-click menu holds its own while open. A dialog, picker or question handles its own keys, Esc
// included: an Esc that closes a picker must not also close the pane behind it.
const scopes = createKeyScopes((error) => store.value?.showProblem(error, 'A key')); // [UI-73] R-121
provide(KEY_SCOPES, scopes);
holdScope(scopes, { layer: 'drag', modal: true, inFields: true, run: bindKeys(DRAG_KEYS, { cancel: () => () => stopDrag(false) }) }, () => !!store.value?.state.drag);
// [CMD-28] Every question and dialog, from the one list of overlays (R-146), on a layer below its component's own.
for (const o of OVERLAYS) if (o.holds) holdScope(scopes, keepsKeys(o.holds), () => !!store.value && o.isOpen(store.value.state));
// A picker holds the keys only while it is drawn; one with nothing to show (its property gone, or
// none for `P`) closes, so it never holds them unseen (ADR 108; Q18's bug: every key lost until a click).
holdWhileShown(scopes, keepsKeys('picker'), { open: () => !!store.value?.state.picker, shown: () => !!store.value?.pickerProps(), close: () => store.value?.closePicker() });
// An inline edit holds the keys from its start, even before its input has the focus, while its row
// is drawn; a row that leaves (deleted on another device; WebKit then sends no focusout) ends it.
const editedRowShown = () => {
  const id = store.value?.state.editingId;
  return !!id && !!store.value?.listRows.value.some((r) => r.kind === 'task' && r.id === id);
};
holdWhileShown(scopes, keepsKeys('row-editor'), { open: () => !!store.value?.state.editingId, shown: editedRowShown, close: () => store.value?.endRename() });
holdScope(scopes, { layer: 'screen', run: registryKeys((k) => (store.value?.takesKey(k) ? screenKey(store.value, k) : undefined)) }); // [CMD-51]

/** A key the screen takes: queued like every key ([CMD-47]); one that brings the list back gives it the focus. */
const screenKey = (s: AppStore, keys: string) => () => {
  s.cursorShown(true); // [UI-31] the keyboard is in use: show where the cursor is
  const from = s.state.screen;
  return s.runKey(keys).then(() => (from !== 'list' && s.state.screen === 'list' ? focusList() : undefined));
};

/** The one key listener (ADR 102): the press in the registry's notation, offered to the scopes. */
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented) return; // the control with the focus used it (the editor's Esc, a calendar's keys)
  const keys = keyString(e, platform);
  if (keys && scopes.dispatch(keys, { inField: isTextField(e.target as Element | null) }) === 'ran') e.preventDefault();
}

onMounted(async () => {
  try {
    exposeFaultHook(onFault);
    const phrases = devicePhrases({ tauri: isTauri, platform: thisPlatform, origin: location.origin }); // [SYNC-21]
    const opened = await openStorage(onFault, phrases);
    volatile.value = !opened.lastingStorage;
    await devSeed(opened.adapter);
    const theme = await startTheme(browserThemeHost(document, window), opened.localState);
    const device = await deviceLabel(opened.localState, thisPlatform); // [DATA-09] ADR 091
    const clock = devClock();
    store.value = await createAppStore({
      account: syncAccount(opened, phrases, { copy: (text) => navigator.clipboard.writeText(text), reload: () => location.reload() }), // [UI-23]
      updates: props.updates, // [UI-81]
      keeping: isTauri || !opened.lastingStorage ? null : browserKeeping(navigator.storage, navigator.permissions), // [UI-40] ADR 148
      storage: opened.adapter, localState: opened.localState, newAccount: opened.created, clock, device, platform, theme, download, onFault,
      textFocused: () => isTextField(document.activeElement), timings: devTimings(), watchDay: (newDay) => watchToday(clock, newDay), exposeQueue: exposeQueueHold,
    });
    await opened.keep(); // ADR 083: the account is set up (seeded if new), so this device keeps it
    exposeStore(store.value);
    exposeTestReads(store.value.core);
    window.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusMoved); // [UI-17] a text field taking or losing the focus pauses or restarts a countdown
    document.addEventListener('focusout', onFocusMoved);
    await focusList();
  } catch (e) {
    logRaw('opening failed', e);
    problems.value = { ...problems.value, fatal: { kind: 'cannot-open', reason: e instanceof Error ? e.message : String(e) } };
  }
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  document.removeEventListener('focusin', onFocusMoved);
  document.removeEventListener('focusout', onFocusMoved);
});
/** After the focus has settled: on `focusout` the next element doesn't have it yet. */
const onFocusMoved = () => setTimeout(() => store.value?.focusMoved());

// Back to the list when a picker, an inline edit or task entry ([CMD-27]) ends.
watch(
  () => [store.value?.state.picker, store.value?.state.editingId, store.value?.state.viewId, store.value?.state.entry],
  ([picker, editing, , entry]) => {
    if (!picker && !editing && !entry && !isTextField(document.activeElement)) return focusList();
    return undefined;
  },
);
// [CMD-32] The Trash takes the keys once it opens, however it was opened.
watch(() => store.value?.state.screen, async (screen) => {
  if (screen === 'trash') await focusList();
});

/** Saves text as a file through the browser (the Tauri webview downloads it too). */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);
}

async function closeScreen() {
  await store.value?.closeScreen(); // queued (ADR 127): the list takes the keys once it is back
  await focusList();
}

// ---------------------------------------------------------------- dragging ([UI-18], [UI-19])

function startDrag(id: string, e: PointerEvent) {
  const s = store.value!;
  s.startDrag(id, e.clientX, e.clientY);
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragUp);
  window.addEventListener('pointercancel', onDragCancel);
  document.body.classList.add('dragging');
  onDragMove(e);
}

function onDragMove(e: PointerEvent) {
  const s = store.value;
  if (!s?.state.drag) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const link = el?.closest<HTMLElement>('[data-view-id]');
  if (link) {
    const box = link.getBoundingClientRect();
    s.dragOver(e.clientX, e.clientY, { viewId: link.dataset.viewId!, x: box.right + CALLOUT_OFFSET.x, y: box.top + CALLOUT_OFFSET.y });
    return;
  }
  const hit = el?.closest('[role=tree]') ? list.value?.hitTest(e.clientX, e.clientY) : null;
  s.dragOver(e.clientX, e.clientY, hit ? { ...hit, indent: list.value!.indentPx() } : null);
}

/** The pointer listeners' end of a drag: a failure is reported, since nothing awaits a DOM listener (R-121). */
const dragProblem = (error: unknown) => store.value?.showProblem(error, 'Drop');
const onDragUp = () => stopDrag(true).catch(dragProblem);
const onDragCancel = () => stopDrag(false).catch(dragProblem);

async function stopDrag(drop: boolean): Promise<void> {
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragUp);
  window.removeEventListener('pointercancel', onDragCancel);
  document.body.classList.remove('dragging');
  // The pointerup that ends a drag would also click what's under it (a sidebar view): swallow it.
  const swallow = (e: Event) => e.stopPropagation();
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  const s = store.value;
  if (!s) return;
  if (!drop) return s.cancelDrag();
  await s.endDrag();
  await focusList();
}

/** [CMD-44] The row editor's Enter, or a click elsewhere, with something changed. */
async function rename(id: string, edit: Changed<RowEdit>) {
  const s = store.value!;
  s.endRename();
  await s.saveRowEdit(id, edit);
  await focusList();
}
</script>

<template>
  <div v-if="volatile || problems.banner" class="banners">
    <div v-if="problems.banner" class="banner" role="alert">{{ BANNER_TEXT.runtime }}</div>
    <div v-if="volatile" class="banner" role="alert">{{ BANNER_TEXT.volatile }}</div>
  </div>
  <div v-if="problems.fatal" class="fatal" role="alert">
    <p>{{ FATAL_TEXT[problems.fatal.kind] }}</p>
    <p v-if="problems.fatal.reason" class="reason">{{ problems.fatal.reason }}</p>
  </div>
  <!-- [UI-81] The update banner above everything, pushing it down; the shell takes the rest (it hides its overflow, so it shrinks). -->
  <div v-else-if="store" class="frame">
  <UpdateBanner v-if="store.state.update === 'waiting'" :text="UPDATE_READY" />
  <AppShell>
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
        @context="(id) => store!.onViewContext(id)"
        @command="(id) => store!.run(id)"
      />
    </template>

    <ViewEditor
      v-if="store.state.screen === 'editor' && store.state.editor && store.schema.value"
      :key="store.state.editor.key"
      :mode="store.state.editor.viewId ? 'edit' : 'new'"
      :session="store.editorSession.value!"
      :builtin="store.state.views.find((v) => v.id === store!.state.editor!.viewId)?.is_builtin ?? false"
      :ctx="store.schema.value.filter"
      :compile="store.schema.value.compile"
      :preview="store.state.editor.preview"
      :check="store.state.editor.check"
      :chip-options="store.chipOptions.value"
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
      :week-start="store.weekStart.value"
      :theme="store.themePreference.value"
      :device-name="store.state.settings.device"
      :device-error="store.state.settings.deviceError"
      :device-focus="store.state.settings.deviceFocus"
      @device-name="(n) => store!.settings.actions.deviceName(n)"
      @device-name-reset="store.settings.actions.deviceNameReset()"
      @section="(k) => store!.openSettings(k)"
      @close="closeScreen"
      @week-start="(d) => store!.settings.actions.weekStart(d)"
      @theme="(theme) => store!.run('settings.setTheme', { theme })"
      @export="store.settings.actions.exportData()"
      @import="(f, m) => store!.settings.actions.importData(f, m)"
      :keep="store.settings.keep.value"
      :version="versionText(BUILD)"
      :views="store.settings.views.value"
      @view-edit="(id) => store!.settings.viewActions.edit(id)"
      @view-pin="(id, on) => store!.settings.viewActions.pin(id, on)"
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
      @sync-on="(on) => store!.sync.actions.setSyncOn(on)"
      @tag-select="(t) => store!.settings.tagActions.select(t)"
      @tag-rename="(f, t, m) => store!.settings.tagActions.rename(f, t, m)"
      @tag-show="(t) => store!.settings.tagActions.show(t)"
      @view-new="store.settings.viewActions.create()"
    >
      <template #properties>
        <PropertySettings
          :properties="store.settings.editableProperties.value"
          :selected-id="store.state.settings.selectedProperty"
          :usage="store.state.settings.usage"
          :preview="store.state.settings.preview"
          :key-error="store.state.settings.keyError"
          :key-confirm="store.state.settings.keyConfirm"
          :builtin-inherited="store.settings.builtinInherited.value"
          @select="(id) => store!.settings.actions.select(id)"
          @create="store.settings.actions.create()"
          @update="(id, e) => store!.settings.actions.update(id, e)"
          @rename="(id, n) => store!.settings.actions.rename(id, n)"
          @rename-confirm="(id, n) => store!.settings.actions.rename(id, n, true)"
          @rename-cancel="store!.settings.actions.cancelKeyTakeover()"
          @preview-type="(id, t) => store!.settings.actions.previewType(id, t)"
          @change-type="(id, t, c) => store!.settings.actions.changeType(id, t, c)"
          @set-inherited="(f, on) => store!.settings.actions.setInherited(f, on)"
          @set-p="(id, on) => store!.settings.actions.setP(id, on)"
        />
      </template>
    </SettingsScreen>
    <HelpScreen v-else-if="store.state.screen === 'help'" :page="store.state.helpPage" @page="(k) => store!.openHelp(k)" @close="closeScreen">
      <CreatingTasksHelp v-if="store.state.helpPage === 'creating'" :today="store.state.today" :week-start="store.weekStart.value" />
      <FilterSyntaxHelp v-else-if="store.state.helpPage === 'syntax'" :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
      <ShortcutsHelp v-else :groups="store.shortcutGroups.value" />
    </HelpScreen>
    <TrashScreen
      v-else-if="store.state.screen === 'trash'"
      ref="trash"
      :rows="store.trashRows.value"
      :selected="store.state.trash.selected"
      :commands="store.trashCommands.value"
      @select="(id) => store!.trashActions.select(id)"
    />
    <template v-else>
    <ViewHeader
      v-if="store.header.value"
      :title="store.header.value.title"
      :icon="store.header.value.icon"
      :tone="store.header.value.tone"
      :filled="store.header.value.filled"
      :subtitle="store.header.value.subtitle"
      :filter-summary="store.header.value.summary"
      :selected="store.state.selection.length"
      :quick-on="store.state.quick !== null"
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
      @save="store.quick.save()"
      @close="store.quick.close().then(() => list?.focus())"
      @down="list?.focus(), store.run('selection.down')"
    />
    <TaskList
      ref="list"
      :label="store.header.value?.title ?? 'Tasks'"
      :rows="store.listRows.value"
      :data="store.rowData.value"
      :selection="store.state.selection"
      :active-id="store.state.activeId"
      :editing-id="store.state.editingId"
      :edit-own="store.editOwn.value"
      :lingering="store.state.lingering"
      :linger-ms="store.lingerMs"
      :double-click-ms="store.doubleClickMs"
      :drag="store.dragView.value?.list"
      @select="(id, mode) => store!.select(id, mode)"
      @rename="rename"
      @cancel-rename="store.endRename(), focusList()"
      @edit="(key) => store!.run('task.rename', undefined, store!.on([key]))"
      @open="(id) => store!.openRow(id)"
      @range="(ids) => store!.loadRows(ids)"
      @drag-start="startDrag"
      @tag="(t) => store!.run('tag.show', { tag: t })"
      :menu="store.contextMenu.value"
      :hide-cursor="!store.state.showCursor"
      @pointer="store.cursorShown(false)"
      @open-selection="store.run('detail.open')"
      :entry="store.entryRow.value"
      :quick="store.quickEntry.value"
      @entry-submit="(title, values) => store!.entry.submit(title, values)"
      @entry-indent="store.entry.indent()"
      @entry-outdent="store.entry.outdent()"
      @entry-end="(title, values) => store!.entry.end(title, values)"
      @context="(key) => store!.onRowContext(key)"
      @command="(id) => store!.run(id)"
    >
      <template #after>
        <CommandButton v-slot="{ label }" command="task.new" class="new-task"><Icon name="plus" :size="16" />{{ label }}</CommandButton>
        <!-- [UI-23] ADR 139 decision 5: while the account holds no tasks and this device doesn't sync. -->
        <JoinHint v-if="!store.state.sync.holdsTasks && !store.state.sync.relay" />
      </template>
    </TaskList>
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
        :flags="store.pane.value.bulk.flags"
        @set-property="(ids, id, value) => store!.run('task.setProperty', { id, value }, store!.on(ids))"
        @set-flag="(ids, field, value) => store!.run('task.setFlag', { field, value }, store!.on(ids))"
      />
      <DetailPane
        v-else-if="store.pane.value?.kind === 'detail'"
        :task="store.pane.value.detail.task"
        :breadcrumb="store.pane.value.detail.breadcrumb"
        :properties="store.pane.value.detail.properties"
        :today="store.state.today"
        @update="(id, field, value) => (field === 'title' ? store!.run('task.rename', { title: value }, store!.on([id])) : store!.run('task.setNotes', { notes: value }, store!.on([id])))"
        @set-property="(task, id, value) => store!.run('task.setProperty', { id, value }, store!.on([task]))"
        @set-flag="(id, f, v) => store!.run('task.setFlag', { field: f, value: v }, store!.on([id]))"
        @edit-fields="store.openSettings('properties')"
        @tag="(t) => store!.run('tag.show', { tag: t })"
      />
      <HelpPane
        v-else-if="store.pane.value?.kind === 'syntax'"
        title="Filter syntax" lead="For view filters and the quick filter."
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
    @choose="(v) => store!.answerAsk(v as 'all' | 'only-this').then(focusList)"
    @cancel="store!.answerAsk(null).then(focusList)"
  />
  <!-- [UI-79] Before removing sync from this device (ADR 145): Cancel has the focus. -->
  <ConfirmDialog
    v-if="store?.state.sync.removeAsk"
    :title="REMOVE_SYNC_QUESTION.title"
    :message="REMOVE_SYNC_QUESTION.message"
    :choices="[{ value: 'remove', label: REMOVE_SYNC_QUESTION.remove, key: 'R', danger: true }]"
    @choose="store!.sync.actions.removeSync()"
    @cancel="store!.sync.actions.keepSyncing()"
  />
  <AddDeviceDialog
    v-if="store?.state.sync.addDevice && store.sync.deviceCode.value"
    :page="store.state.sync.addDevice" :text="store.sync.deviceCode.value" :phrase="store.sync.phrase" :relay="store.state.sync.relay ?? ''"
    @show-code="store!.sync.actions.showCode()" @toggle-words="store!.sync.actions.toggleWords()" @close="store!.sync.actions.closeAddDevice()"
    @copy="store!.sync.actions.copyJoinText()"
  />
  <SyncDialog
    v-if="store?.state.sync.dialog"
    :page="store.state.sync.dialog.page" :phrase="store.sync.phrase" :tasks="store.state.sync.dialog.tasks" :error="store.state.sync.dialog.error"
    @choose="(way) => store!.sync.actions.choose(way)" @back="store!.sync.actions.back()" @continue="(relay) => store!.sync.actions.checkRelay(relay)"
    @start="(relay) => store!.sync.actions.start(relay)" @join="(phrase, relay) => store!.sync.actions.join(phrase, relay)"
    @export-first="store!.sync.actions.exportFirst()" @copy="store!.sync.actions.copyPhrase()"
  />
  <DragOverlay v-if="store?.dragView.value" :ghost="store.dragView.value.ghost" :callout="store.dragView.value.callout" :hint="store.dragView.value.hint" />
  <Toast
    v-if="store"
    :message="store.state.toast?.message"
    :undo-version="store.state.toast?.undoVersion"
    @hold="store.toastHold"
  />
</template>

<style scoped>
.frame {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.banners {
  position: fixed;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: var(--layer-banner);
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
  gap: 10px;
  min-height: var(--row-h);
  margin-top: 6px;
  padding: 0 0 0 38px;
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}

.fatal {
  padding: 32px;
  color: var(--red);
}

.fatal .reason {
  color: var(--mute);
}
</style>
