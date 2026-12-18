<script setup lang="ts">
// What the app draws over its screens: the pickers, the questions, the repeat builder, the text size panel, the sync
// dialogs, a drag's ghost, a long command's dialog ([EXP-10]) and the toasts. Each is the store's to open and close.
import {
  AddDeviceDialog,
  ConfirmDialog,
  DragOverlay,
  PickerDialog,
  RepeatBuilder,
  SyncDialog,
  TextSizePanel,
  Toast,
  WorkingDialog,
  type browserCamera,
} from '@cinnabar/ui';
import { busyShown, REMOVE_SYNC_QUESTION } from '@cinnabar/core';
import { computed } from 'vue';
import type { AppStore } from './store';

const props = defineProps<{
  store: AppStore;
  /** [UI-23] ADR 171: Join's scanner, where the host offers one. */
  camera: ReturnType<typeof browserCamera> | null;
}>();
/** [UI-102] The repeat builder as drawn, worked out once a render (its line reads every task it acts on). */
const repeatBuilder = computed(() => props.store.repeatBuilder.props());
/** [UI-92] [EXP-10] What slow work shows: the toasts' line, or a long command's dialog (core's `busyShown`). */
const busy = computed(() => busyShown(props.store.state.busy, props.store.state.working));
</script>

<template>
  <template v-if="store.state.picker && store.pickerProps()">
    <PickerDialog
      :key="`${store.state.picker.kind}:${store.state.picker.property ?? ''}`"
      v-bind="store.pickerProps()!"
      :phone="store.state.phone"
      :finger="store.state.finger"
      :keyboard-up="store.state.keyboardUp"
      @pick="(v) => store.onPick(v)"
      @close="store.closePicker()"
    />
  </template>
  <ConfirmDialog
    v-if="store.state.ask"
    :title="store.state.ask.title"
    :message="store.state.ask.message"
    :choices="[
      { value: 'only-this', label: store.state.ask.only, key: 'O' },
      { value: 'all', label: store.state.ask.all, default: true },
    ]"
    @choose="(v) => store.answerAsk(v as 'all' | 'only-this')"
    @cancel="store.answerAsk(null)"
  />
  <!-- [UI-93] Before erasing this device's data (ADR 176), and [UI-79] before removing sync (ADR 145): Cancel has the focus. -->
  <ConfirmDialog
    v-if="store.state.eraseAsk"
    v-bind="store.erase.question.value"
    @choose="store.erase.actions.erase()"
    @cancel="store.erase.actions.cancel()"
  />
  <ConfirmDialog
    v-if="store.state.sync.removeAsk"
    :title="REMOVE_SYNC_QUESTION.title"
    :message="REMOVE_SYNC_QUESTION.message"
    :choices="[{ value: 'remove', label: REMOVE_SYNC_QUESTION.remove, key: 'R', danger: true }]"
    @choose="store.sync.actions.removeSync()"
    @cancel="store.sync.actions.keepSyncing()"
  />
  <RepeatBuilder
    v-if="repeatBuilder"
    v-bind="repeatBuilder"
    @controls="(c) => store.repeatBuilder.setControls(c)"
    @text="(t) => store.repeatBuilder.setText(t)"
    @submit="store.repeatBuilder.submit()"
    @back="store.repeatBuilder.back()"
  />
  <TextSizePanel
    v-if="store.state.textSizePanel"
    :size="store.textSize.value"
    :chosen="store.textSizeChosen.value"
    @close="store.settings.actions.closeTextSize()"
  />
  <AddDeviceDialog
    v-if="store.state.sync.addDevice && store.sync.deviceCode.value"
    :phone="store.state.phone"
    :page="store.state.sync.addDevice"
    :text="store.sync.deviceCode.value"
    :phrase="store.sync.phrase"
    :relay="store.state.sync.relay ?? ''"
    @show-code="store.sync.actions.showCode()"
    @toggle-words="store.sync.actions.toggleWords()"
    @close="store.sync.actions.closeAddDevice()"
    @copy="store.sync.actions.copyJoinText()"
  />
  <SyncDialog
    v-if="store.state.sync.dialog"
    :phone="store.state.phone"
    :page="store.state.sync.dialog.page"
    :phrase="store.sync.phrase"
    :tasks="store.state.sync.dialog.tasks"
    :error="store.state.sync.dialog.error"
    :camera="camera"
    @choose="(way) => store.sync.actions.choose(way)"
    @back="store.sync.actions.back()"
    @continue="(relay) => store.sync.actions.checkRelay(relay)"
    @start="(relay) => store.sync.actions.start(relay)"
    @join="(phrase, relay) => store.sync.actions.join(phrase, relay)"
    @copy="store.sync.actions.copyPhrase()"
  />
  <DragOverlay
    v-if="store.dragView.value"
    :ghost="store.dragView.value.ghost"
    :callout="store.dragView.value.callout"
    :hint="store.dragView.value.hint"
  />
  <DragOverlay
    v-else-if="store.sidebarDragView.value"
    :ghost="store.sidebarDragView.value.ghost"
    :hint="store.sidebarDragView.value.hint"
  /><!-- [UI-115] -->
  <!-- [EXP-10] ADR 182: a long command says what it does; it takes "Working…"'s place, and adds its 30 s words. -->
  <WorkingDialog v-if="busy.dialog" :text="busy.dialog.text" :note="busy.dialog.note" :long="busy.dialog.long" />
  <Toast
    :message="store.state.toast?.message"
    :undo-version="store.state.toast?.undoVersion"
    :busy="busy.toast"
    @hold="store.toastHold"
  />
</template>
