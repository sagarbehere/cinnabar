<script setup lang="ts">
import {
  AppShell, BulkPane, ConfirmDialog, CreatingTasksHelp, DetailPane, DragOverlay, FilterSyntaxHelp, HelpPane, HelpScreen, Icon, TrashScreen, KEY_OF, PickerDialog, PropertySettings, QuickFilterBar, SettingsScreen, ShortcutsHelp, Sidebar, TaskList, Toast, ViewEditor, ViewHeader, ViewNotice,
  browserThemeHost, startTheme,
} from '@cinnabar/ui';
import { BANNER_TEXT, deviceLabel, FATAL_TEXT, FILTER_HELP, FILTER_HELP_NOTES, formatKeys, platformName, plural, type RowEdit } from '@cinnabar/core';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import { devClock, devLinger, devSeed, exposeFaultHook, exposeTestReads } from './dev';
import { afterFault, NO_PROBLEMS, type Problems } from './errors';
import { isTextField, keyString } from './keyboard';
import { openStorage } from './storage';
import { createAppStore, type AppStore } from './store';

const store = shallowRef<AppStore | null>(null);
/** [UI-73] No database to use, or a storage error while running (ADR 052). */
const problems = ref<Problems>(NO_PROBLEMS);
function onFault(fault: StorageFault | null) {
  if (fault) console.error('storage fault', fault.kind, fault.detail); // the raw error, for the console only
  problems.value = afterFault(problems.value, fault);
}
/** The browser gave no persistent storage (e.g. a private window): data lives only in memory. */
const volatile = ref(false);
const list = ref<InstanceType<typeof TaskList>>();
const trash = ref<InstanceType<typeof TrashScreen>>();
const platform = /Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : 'other';
// [UI-61] Tooltips show each control's key, from the command registry.
provide(KEY_OF, (id) => (id.startsWith('keys:') ? formatKeys(id.slice(5), platform) : store.value?.keyOf(id)));

const focusList = async () => {
  await nextTick();
  if (store.value?.state.screen === 'trash') trash.value?.focus(); // [CMD-32] its keys go to it
  else list.value?.focus();
};

function onKey(e: KeyboardEvent) {
  const s = store.value;
  if (s?.state.drag) {
    if (e.key === 'Escape') {
      e.preventDefault();
      stopDrag(false);
    }
    return;
  }
  if (!s || s.state.picker || s.state.ask) return; // the open picker, or question ([TREE-11]), handles its own keys
  // The right-click menu ([UI-50]) and dialogs (pickers) handle their own keys, Esc included: an Esc
  // that closes a picker must not also close the pane behind it.
  if ((e.target as Element | null)?.closest?.('[role=menu], [role=dialog]')) return;
  if (s.state.editingId) return; // an inline edit has started, even if its input isn't focused yet
  if (s.state.screen !== 'list' && s.state.screen !== 'trash') {
    // The editor, Settings and Help handle their own keys; Escape closes them from anywhere.
    if (e.key === 'Escape' && !e.defaultPrevented) closeScreen();
    return;
  }
  if (isTextField(document.activeElement) && e.key !== 'Escape') return; // typing isn't a shortcut
  const keys = keyString(e, platform);
  if (!keys || !s.registry.isBound(keys)) return;
  s.state.showCursor = true; // [UI-31] the keyboard is in use: show where the cursor is
  e.preventDefault();
  void s.runKey(keys);
}

onMounted(async () => {
  try {
    exposeFaultHook(onFault);
    const opened = await openStorage(onFault, () => (volatile.value = true));
    await devSeed(opened.adapter);
    const theme = await startTheme(browserThemeHost(document, window), opened.localState);
    const device = await deviceLabel(opened.localState, platformName(navigator.userAgent, navigator.maxTouchPoints)); // [DATA-09] ADR 091
    store.value = await createAppStore({ storage: opened.adapter, localState: opened.localState, newAccount: opened.created, clock: devClock(), device, platform, theme, download, onFault, ...devLinger() });
    opened.keep(); // ADR 083: the account is set up (seeded if new), so this device keeps it
    if (import.meta.env.DEV) (window as unknown as { __cinnabar: AppStore }).__cinnabar = store.value;
    exposeTestReads(store.value.core);
    window.addEventListener('keydown', onKey);
    await focusList();
  } catch (e) {
    console.error('opening failed', e);
    problems.value = { ...problems.value, fatal: { kind: 'cannot-open', reason: e instanceof Error ? e.message : String(e) } };
  }
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

// Back to the list when a picker, an inline edit or task entry ([CMD-27]) ends.
watch(
  () => [store.value?.state.picker, store.value?.state.editingId, store.value?.state.viewId, store.value?.state.entry],
  ([picker, editing, , entry]) => {
    if (!picker && !editing && !entry && !isTextField(document.activeElement)) void focusList();
  },
);

/** Saves text as a file through the browser (the Tauri webview downloads it too). */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// [CMD-33] A checkbox click at the same spot as the last one, right after a row left the list, is
// the row below sliding under a pointer that didn't move: ignore it.
let pointer = { x: -1, y: -1 };
let lastToggle = { x: -100, y: -100 };
window.addEventListener('pointerdown', (e) => (pointer = { x: e.clientX, y: e.clientY }), { capture: true });
function toggleFromList(id: string) {
  const s = store.value!;
  const samePlace = Math.hypot(pointer.x - lastToggle.x, pointer.y - lastToggle.y) < 6;
  if (s.justShifted() && samePlace) return;
  lastToggle = pointer;
  s.select(id, 'replace');
  void s.run('task.toggleComplete', undefined, s.on([id])); // ADR 055: the row clicked, not what is selected when it runs
}

/** [TREE-11] "Complete “Plan trip” and its 4 open subtasks?" / "Complete 3 tasks and their 7 open subtasks?" */
function askMessage(q: { title: string | null; tasks: number; subtasks: number }): string {
  const subtasks = plural(q.subtasks, 'open subtask', 'open subtasks');
  return q.title !== null ? `Complete “${q.title}” and its ${subtasks}?` : `Complete ${q.tasks} tasks and their ${subtasks}?`;
}

function closeScreen() {
  store.value?.closeScreen();
  void focusList();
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
    s.dragOver(e.clientX, e.clientY, { viewId: link.dataset.viewId!, x: box.right + 16, y: box.top - 6 });
    return;
  }
  const hit = el?.closest('[role=tree]') ? list.value?.hitTest(e.clientX, e.clientY) : null;
  s.dragOver(e.clientX, e.clientY, hit ? { ...hit, indent: list.value!.indentPx() } : null);
}

const onDragUp = () => stopDrag(true);
const onDragCancel = () => stopDrag(false);

function stopDrag(drop: boolean) {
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
  if (drop) void s.endDrag().then(focusList);
  else s.cancelDrag();
}

/** [CMD-44] The row editor's Enter, or a click elsewhere, with something changed. */
async function rename(id: string, edit: RowEdit) {
  const s = store.value!;
  s.state.editingId = null;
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
  <AppShell v-else-if="store">
    <template #sidebar>
      <Sidebar
        :builtin="store.sidebar.value.builtin"
        :groups="store.sidebar.value.groups"
        :active-id="store.state.screen === 'trash' || store.state.screen === 'help' ? null : store.state.viewId"
        sync-label="Local only"
        :platform="platform"
        :drop="store.dragView.value?.sidebar"
        @select="(id) => store!.openFromSidebar(id)"
        @quick-find="store.run('palette.open')"
        @new-view="store.run('view.new')"
        @settings="store.run('settings.open')"
        @help="store.run('help.open')"
        @trash="store.run('trash.open').then(focusList)"
        :trash-count="store.state.trash.items.length"
        :screen="['help', 'trash', 'settings'].includes(store.state.screen) ? (store.state.screen as 'help' | 'trash' | 'settings') : null"
        :menu="store.viewMenu.value"
        @context="(id) => store!.onViewContext(id)"
        @command="(id) => store!.run(id)"
      />
    </template>

    <ViewEditor
      v-if="store.state.screen === 'editor' && store.state.editor && store.schema.value"
      :key="store.state.editor.key"
      :mode="store.state.editor.viewId ? 'edit' : 'new'"
      :initial="store.state.editor.initial"
      :initial-tab="store.state.editor.tab"
      :builtin="store.state.views.find((v) => v.id === store!.state.editor!.viewId)?.is_builtin ?? false"
      :ctx="store.schema.value.filter"
      :compile="store.schema.value.compile"
      :preview="store.state.editor.preview"
      :check="store.state.editor.check"
      :chip-options="store.schema.value.properties.map((p) => ({ key: p.key, name: p.name }))"
      :error="store.state.editor.error"
      :leaving="store.state.editor.leaving ? store.state.editor.initial.name : null"
      @change="(d) => store!.editorChange(d)"
      @dirty="(d) => store!.editorLeave.dirty(d)"
      @stay="store.editorLeave.stay()"
      @discard="store.editorLeave.discard()"
      @save="(d) => store!.saveView(d)"
      @cancel="closeScreen"
    />
    <SettingsScreen
      v-else-if="store.state.screen === 'settings'"
      :section="store.state.settings.section"
      :week-start="store.state.settings.weekStart"
      :theme="store.state.settings.theme"
      :device-name="store.state.settings.device"
      :device-error="store.state.settings.deviceError"
      :device-focus="store.state.settings.deviceFocus"
      @device-name="(n) => store!.settingsActions.deviceName(n)"
      @device-name-reset="store.settingsActions.deviceNameReset()"
      @section="(k) => store!.settingsSection(k)"
      @close="closeScreen"
      @week-start="(d) => store!.settingsActions.weekStart(d)"
      @theme="(t) => store!.settingsActions.theme(t)"
      @export="store.settingsActions.exportData()"
      @import="(f, m) => store!.settingsActions.importData(f, m)"
      :views="store.settingsViews.value"
      @view-edit="(id) => store!.viewActions.edit(id)"
      @view-pin="(id, on) => store!.viewActions.pin(id, on)"
      @view-reset="(id) => store!.viewActions.reset(id)"
      @view-delete="(id) => store!.viewActions.remove(id)"
      @restore-builtins="store.viewActions.restore()"
      :selected-view-id="store.state.settings.selectedViewId"
      @view-select="(id) => store!.selectSettingsView(id)"
      :tags="store.state.settings.tags"
      :selected-tag="store.state.settings.selectedTag"
      :tag-views="store.state.settings.tagViews"
      :tag-error="store.state.settings.tagError"
      @tag-select="(t) => store!.tagActions.select(t)"
      @tag-rename="(f, t, m) => store!.tagActions.rename(f, t, m)"
      @tag-delete="(t) => store!.tagActions.remove(t)"
      @tag-show="(t) => store!.tagActions.show(t)"
      @view-new="store.viewActions.create()"
    >
      <template #properties>
        <PropertySettings
          :properties="store.editableProperties.value"
          :selected-key="store.state.settings.selectedKey"
          :usage="store.state.settings.usage"
          :preview="store.state.settings.preview"
          :key-error="store.state.settings.keyError"
          :key-confirm="store.state.settings.keyConfirm"
          :builtin-inherited="store.builtinInherited.value"
          @select="(k) => store!.selectProperty(k)"
          @create="store.settingsActions.create()"
          @update="(k, e) => store!.settingsActions.update(k, e)"
          @rename="(k, n) => store!.settingsActions.rename(k, n)"
          @rename-confirm="(k, n) => store!.settingsActions.rename(k, n, true)"
          @rename-cancel="store!.settingsActions.cancelKeyTakeover()"
          @preview-type="(k, t) => store!.settingsActions.previewType(k, t)"
          @change-type="(k, t, c) => store!.settingsActions.changeType(k, t, c)"
          @delete="(k) => store!.settingsActions.remove(k)"
          @set-inherited="(f, on) => store!.settingsActions.setInherited(f, on)"
        />
      </template>
    </SettingsScreen>
    <HelpScreen v-else-if="store.state.screen === 'help'" :page="store.state.helpPage" @page="(k) => (store!.state.helpPage = k)" @close="closeScreen">
      <CreatingTasksHelp v-if="store.state.helpPage === 'creating'" :today="store.state.today" :week-start="store.state.settings.weekStart" />
      <FilterSyntaxHelp v-else-if="store.state.helpPage === 'syntax'" :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
      <ShortcutsHelp v-else :groups="store.shortcutGroups.value" />
    </HelpScreen>
    <TrashScreen
      v-else-if="store.state.screen === 'trash'"
      ref="trash"
      :rows="store.trashRows.value"
      :selected="store.state.trash.selected"
      @select="(id) => store!.trashActions.select(id)"
      @restore="(id) => store!.trashActions.restore(id)"
      @purge="(id) => store!.trashActions.purge(id)"
      @empty="store.trashActions.empty()"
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
      @quick-filter="store.run('view.quickFilter')"
      @options="store.run('view.edit')"
      @open-selection="store.state.detailOpen = true"
    />
    <ViewNotice
      v-if="store.viewNotice.value"
      v-bind="store.viewNotice.value"
      @action="(id) => store!.run(id)"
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
      @syntax="store.run('help.filterSyntax')"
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
      :edit-own="store.state.editOwn"
      :lingering="store.state.lingering"
      :linger-ms="store.lingerMs"
      :drag="store.dragView.value?.list"
      @select="(id, mode) => store!.select(id, mode)"
      @toggle-complete="toggleFromList"
      @toggle-expand="(id) => (store!.select(id, 'replace'), store!.run(store!.state.collapsed.has(id) ? 'tree.expand' : 'tree.collapse', undefined, store!.on([id])))"
      @rename="rename"
      @cancel-rename="(store.state.editingId = null), focusList()"
      @edit="(key) => store!.run('task.rename', undefined, store!.on([key]))"
      @open="(id) => store!.openRow(id)"
      @range="(ids) => store!.loadRows(ids)"
      @drag-start="startDrag"
      @tag="(t) => store!.run('tag.show', { tag: t })"
      :menu="store.contextMenu.value"
      :hide-cursor="!store.state.showCursor"
      @pointer="store.state.showCursor = false"
      @open-selection="store.state.detailOpen = true"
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
        <button type="button" class="new-task" :title="store.keyOf('task.new') ? `New task (${store.keyOf('task.new')})` : 'New task'" @click="store.run('task.new')"><Icon name="plus" :size="16" />New task</button>
      </template>
    </TaskList>
    </template>

    <template #detail>
      <BulkPane
        v-if="store.state.detailOpen && store.bulk.value"
        :count="store.bulk.value.count"
        :fields="store.bulk.value.fields"
        :properties="store.bulk.value.properties"
        :all-done="store.bulk.value.allDone"
        @pick="(command, key) => store!.pickField(command, key)"
        @set-property="(key, value) => store!.run('task.setProperty', { key, value })"
        @complete="store.run('task.toggleComplete')"
        @move="store.run('task.moveTo')"
        @delete="store.run('task.delete')"
        @close="store.state.detailOpen = false"
      />
      <DetailPane
        v-else-if="store.state.detailOpen && store.detail.value"
        :task="store.detail.value.task"
        :breadcrumb="store.detail.value.breadcrumb"
        :properties="store.detail.value.properties"
        :today="store.state.today"
        @update="(id, field, value) => store!.run(field === 'title' ? 'task.rename' : 'task.setNotes', field === 'title' ? { title: value } : { notes: value }, store!.on([id]))"
        @pick="(command, key) => store!.pickField(command, key)"
        @set-property="(key, value) => store!.run('task.setProperty', { key, value })"
        @toggle-complete="store.run('task.toggleComplete')"
        @set-flag="(f, v) => store!.run('task.setFlag', { field: f, value: v })"
        @edit-fields="store.openSettings('properties')"
        @tag="(t) => store!.run('tag.show', { tag: t })"
        @close="store.state.detailOpen = false"
      />
      <HelpPane
        v-else-if="store.state.helpPane === 'syntax' && store.state.screen === 'list'"
        title="Filter syntax" lead="For view filters and the quick filter."
        @close="store.state.helpPane = null"
      >
        <FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
      </HelpPane>
    </template>
  </AppShell>

  <template v-if="store && store.state.picker && store.pickerProps()">
    <PickerDialog
      :key="`${store.state.picker.kind}:${store.state.picker.key ?? ''}`"
      v-bind="store.pickerProps()!"
      @pick="(v) => store!.onPick(v)"
      @close="store.state.picker = null"
    />
  </template>
  <ConfirmDialog
    v-if="store?.state.ask"
    title="Complete subtasks?"
    :message="askMessage(store.state.ask)"
    :choices="[
      { value: 'only-this', label: store.state.ask.tasks === 1 ? 'Only this one' : 'Only these', key: 'O' },
      { value: 'all', label: 'Complete all', default: true },
    ]"
    @choose="(v) => store!.answerAsk(v as 'all' | 'only-this').then(focusList)"
    @cancel="store!.answerAsk(null).then(focusList)"
  />
  <DragOverlay v-if="store?.dragView.value" :ghost="store.dragView.value.ghost" :callout="store.dragView.value.callout" :hint="store.dragView.value.hint" />
  <Toast
    v-if="store"
    :message="store.state.toast?.message"
    :action-label="store.state.toast?.action"
    @action="store.undoFromToast()"
    @hold="store.toastHold"
  />
</template>

<style scoped>
.banners {
  position: fixed;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 60;
}

.banner {
  padding: 6px 14px;
  border-radius: 0 0 8px 8px;
  background: var(--red);
  color: var(--bg);
  font-size: 13px;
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
  font-size: 14px;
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
