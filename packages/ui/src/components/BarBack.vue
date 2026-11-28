<script setup lang="ts">
// [UI-24] [UI-84] [UI-87] A phone screen's back control, at its top left (ADR 172 decision 3): its command, a chevron and its
// words ("‹ Views", "‹"); the press area, colour and size of the phone's bar are `.bar-button`'s, with "⋯"'s (`BarMore`, R-264).
// The chevron is drawn, at `.bar-chevron`'s size: a text "‹" read as a speck (the iPhone check's L2).
import type { BareCommandId } from '@cinnabar/core';
import { ref } from 'vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{
  command: BareCommandId;
  /** It has no words, the chevron alone: its name for a screen reader is its command's title (Q77, review F2 of 8e79ece). */
  icon?: boolean | undefined;
}>();

const control = ref<{ focus: () => void }>();
/** [UI-87] R-276, R-285: a screen coming up focuses its "‹" through this, not by its class. */
defineExpose({ focus: () => control.value?.focus() });
</script>

<template>
  <CommandButton ref="control" :command="command" class="bar-button bare-button" :icon="icon"
    ><Icon name="chevron-left" class="bar-chevron" /><slot
  /></CommandButton>
</template>

<style scoped>
/* [UI-118] the back control's words at a row's size, as iOS's back button; its chevron keeps `.bar-chevron`'s */
.bar-button {
  font-size: var(--text-body);
}
</style>
