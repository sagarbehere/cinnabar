<script setup lang="ts">
// [CMD-57] A date's picker (a built-in date's or a date property's): its time box under the calendar, and *No time*. What it reads is core's
// (`timeBoxEdit`); what a pick sends with it is core's (`withTimeBox`, `timeBoxPick`, R-452), which the picker dialog runs.
import { TIME_BOX_KEYS } from '@cinnabar/core';
import { useId, useTemplateRef } from 'vue';
import { inZone } from '../logic/format';
import { bindKeys, useFieldKeys } from '../logic/keymap';

defineProps<{
  /** Why a pick waits: the text isn't a time; none while it reads or nothing was tried. */
  problem: string | null;
  /** D110: the zone the task's own time was set in, when it isn't this device's: the box's time is that zone's. */
  zone: string | null;
}>();
const emit = defineEmits<{ set: []; noTime: [] }>();
const text = defineModel<string>({ required: true });

const box = useTemplateRef<HTMLInputElement>('box');
const none = useTemplateRef<HTMLButtonElement>('none');
const problemId = useId();
// Enter (return on the phone) in the box sets the time, and on *No time* clears it, in the picker's layer (ADR 102).
useFieldKeys(
  'picker',
  () => box.value?.parentElement,
  bindKeys(TIME_BOX_KEYS, {
    set: () => (document.activeElement === none.value ? () => emit('noTime') : () => emit('set')),
  }),
);
defineExpose({ focus: () => box.value?.focus() });
</script>

<template>
  <div class="tb">
    <label class="tb-label" :for="`${problemId}-box`">Time</label>
    <input
      :id="`${problemId}-box`"
      ref="box"
      v-model="text"
      class="tb-box form-control"
      placeholder="9:30, 5pm"
      autocomplete="off"
      :aria-invalid="problem ? 'true' : undefined"
      :aria-describedby="problem ? problemId : undefined"
    />
    <span v-if="zone" class="tb-zone">{{ inZone(zone) }}</span>
    <button ref="none" type="button" class="tb-none text-button" @click="emit('noTime')">No time</button>
    <p v-if="problem" :id="problemId" class="tb-problem" role="status">{{ problem }}</p>
  </div>
</template>

<style>
/* Not scoped: it renders inside the teleported picker dialog. Classes are prefixed tb-. */
.tb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3); /* the calendar's */
  border-top: 1px solid var(--line);
  font-size: var(--text-control-small);
}

.tb-label {
  color: var(--mute);
}

.tb-box {
  width: var(--time-box-w);
  font-variant-numeric: tabular-nums;
}

.tb-none {
  min-width: var(--press-min); /* [UI-32] a finger's press, its words centred in it */
  text-align: center;
}

.tb-zone {
  color: var(--mute);
}

.tb-problem {
  flex-basis: 100%;
  margin: 0;
  color: var(--red);
}
</style>
