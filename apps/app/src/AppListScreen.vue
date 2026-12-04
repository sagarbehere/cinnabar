<script setup lang="ts">
// A view's screen, wired to the store: its header, a notice, the quick filter, the task list with the desktop's
// "New task" under it, and the selection mode's bar or the floating + ([UI-85], [UI-96]).
import {
  CommandButton,
  FloatingAdd,
  Icon,
  JoinHint,
  QuickFilterBar,
  SelectionBar,
  TaskList,
  ViewHeader,
  ViewNotice,
  MADE_MARK_MS,
} from '@cinnabar/ui';
import { selectedTasksText } from '@cinnabar/core';
import { ref } from 'vue';
import type { AppStore } from './store';

defineProps<{ store: AppStore }>();
const emit = defineEmits<{
  /** [UI-18] A task row was dragged past the threshold: the app follows the pointer from here. */
  'drag-start': [id: string, event: PointerEvent];
}>();
const list = ref<InstanceType<typeof TaskList>>();
/** The task list, which takes the keys and which a drag reads. */
defineExpose({ list: () => list.value });
</script>

<template>
  <ViewHeader
    v-if="store.header.value"
    :title="store.header.value.title"
    :icon="store.header.value.icon"
    :tone="store.header.value.tone"
    :filled="store.header.value.filled"
    :back="store.state.phone"
    :new-task="store.header.value.newTask === 'header'"
    :date="store.header.value.date"
    :count="store.header.value.count"
    :filter-summary="store.header.value.summary"
    :grouping="store.header.value.grouping"
    :problem="store.header.value.problem"
    :selected="store.state.selection.length"
    :quick-on="store.state.quick !== null"
    :menu="store.viewScreenMenu.value"
    :menu-open="store.state.menu === 'list'"
    :selecting="store.state.selecting"
    :sync="store.sync.shown.value"
    @command="(id) => store.run(id)"
    @menu="(open) => store.menuShown('list', open)"
  />
  <ViewNotice v-if="store.viewNotice.value" v-bind="store.viewNotice.value" />
  <QuickFilterBar
    v-if="store.state.quick"
    :text="store.state.quick.text"
    :count="store.countText.value"
    :note="store.state.quick.note?.text ?? null"
    :syntax="store.state.quick.note?.offersSyntax === true"
    :can-save="store.state.quick.applied !== null"
    :focus-key="store.state.quick.focus"
    @input="(t) => store.quick.type(t)"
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
    :chosen="store.state.chosen"
    :active-id="store.state.activeId"
    :editing-id="store.state.editingId"
    :edit-own="store.editOwn.value"
    :edit-text="store.state.editText"
    :lingering="store.state.lingering"
    :held="store.heldIds.value"
    :linger-ms="store.lingerMs"
    :jump="store.state.listJump"
    :made="store.state.made ? { id: store.state.made, ms: MADE_MARK_MS } : null"
    :double-click-ms="store.doubleClickMs"
    :drag="store.dragView.value?.list"
    @select="(id, mode, inputAt, pickedAt) => store.rowClicked(id, mode, inputAt, pickedAt)"
    @end-rename="store.endRename()"
    @open="(id, inputAt) => store.rowOpened(id, inputAt)"
    @range="(ids) => store.rowsInView(ids)"
    @drag-start="(id, e) => emit('drag-start', id, e)"
    :menu="store.contextMenu.value"
    :hide-cursor="!store.state.showCursor"
    @pointer="store.cursorShown(false)"
    :phone="store.state.phone"
    :finger="store.state.finger"
    :selecting="store.state.selecting"
    :entry="store.entryRow.value"
    :quick="store.quickEntry.value"
    @entry-submit="(title, values) => store.entry.submit(title, values)"
    @entry-indent="store.entry.indent()"
    @entry-outdent="store.entry.outdent()"
    @entry-end="(title, values) => store.entry.end(title, values)"
    @context="(key) => store.onRowContext(key)"
    :before-menu="(key) => store.rowMenuReady(key)"
    @command="(id) => store.run(id)"
    :menu-open="store.state.menu === 'row'"
    @menu="(open) => store.menuShown('row', open)"
  >
    <template #after>
      <!-- the desktop's; the phone has its floating + -->
      <CommandButton v-if="!store.state.phone" v-slot="{ label }" command="task.new" class="new-task"
        ><Icon name="plus" size="s" />{{ label }}</CommandButton
      >
      <!-- [UI-23] ADR 139 decision 5: while the account holds no tasks and this device doesn't sync. -->
      <JoinHint v-if="!store.state.sync.holdsTasks && !store.state.sync.relay" />
    </template>
  </TaskList>
  <!-- [UI-85] D96: the selection mode's bar, in the floating +'s place: across the bottom on the phone, at the bottom of the list's column elsewhere -->
  <SelectionBar
    v-if="store.state.selecting"
    :text="selectedTasksText(store.state.selection.length)"
    :items="store.selectionBar.value"
    :none="store.state.selection.length === 0"
    :in-column="!store.state.phone"
    @command="(id) => store.runSelectionBar(id)"
  />
  <!-- [UI-96] [UI-25] the floating + under a finger, at every size (on the phone the quick-add sheet) -->
  <FloatingAdd v-if="store.header.value?.newTask === 'floating'" :in-column="!store.state.phone" />
</template>

<style scoped>
.new-task {
  display: flex;
  align-items: center;
  gap: var(--row-gap);
  min-height: var(--row-h);
  margin-top: var(--space-2);
  padding: 0 0 0 var(--row-check);
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}
</style>
