<script setup lang="ts">
// [UI-24] [UI-84] [UI-87] A phone screen's back control, at its top left (ADR 172 decision 3): its command and its words
// ("‹ Views", "‹"); the press area, colour and size of the phone's bar are `.bar-button`'s, with "⋯"'s (`BarMore`, R-264).
import type { BareCommandId } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';

defineProps<{
  command: BareCommandId;
  /** Its name for a screen reader, when its words are a glyph alone ("‹": "Back"). */
  label?: string | undefined;
}>();
</script>

<template>
  <CommandButton :command="command" class="bar-button bare-button" :aria-label="label"><slot /></CommandButton>
</template>
