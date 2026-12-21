<script setup lang="ts">
// [UI-24] [UI-84] [UI-87] A phone screen's back control, at its top left (ADR 172 decision 3): its command and a chevron, "‹"
// alone on every screen (ADR 264); the press area, colour and size of the phone's bar are `.bar-button`'s, with "⋯"'s
// (`BarMore`). The chevron is drawn, at `.bar-chevron`'s size: a text "‹" read as a speck.
import type { BareCommandId } from '@cinnabar/core';
import { ref } from 'vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ command: BareCommandId }>();

const control = ref<{ focus: () => void }>();
/** [UI-87] A screen coming up focuses its "‹" through this, not by its class. */
defineExpose({ focus: () => control.value?.focus() });
</script>

<template>
  <!-- It has no words: its name for a screen reader is its command's title ("Back", "Show views") -->
  <CommandButton ref="control" :command="command" class="bar-button bare-button" icon
    ><Icon name="chevron-left" class="bar-chevron"
  /></CommandButton>
</template>
