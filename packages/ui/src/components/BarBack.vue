<script setup lang="ts">
// [UI-24] [UI-84] [UI-87] A phone screen's back control, at its top left (ADR 172 decision 3): its command and its words
// ("‹ Views", "‹"); the press area, colour and size of the phone's bar are `.bar-button`'s, with "⋯"'s (`BarMore`, R-264).
import type { BareCommandId } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';

defineProps<{
  command: BareCommandId;
  /** Its words are a glyph alone ("‹"): its name for a screen reader is its command's title (Q77, review F2 of 8e79ece). */
  icon?: boolean | undefined;
}>();
</script>

<template>
  <CommandButton :command="command" class="bar-button bare-button" :icon="icon"><slot /></CommandButton>
</template>
