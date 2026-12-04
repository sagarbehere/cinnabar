<script setup lang="ts">
// [UI-04] [UI-49] A view's date and count, and from two tasks selected a button that opens the pane: the desktop's
// subtitle and the phone's line under the name ([UI-24], ADR 193) alike, written once (review F4 of 92ccb28).
import { selectedCountText } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';

// [UI-24] Where the phone's line wraps, each part of the count ("11 tasks", "8 in Someday", ADR 248) stays on one line:
// a span of its own that doesn't wrap; the date and the parts come as fields, never split from one text.
defineProps<{
  date: string;
  count?: readonly string[] | undefined;
  selected?: number | undefined;
  selecting?: boolean | undefined;
}>();
</script>

<template>
  {{ date
  }}<template v-for="part in count ?? []" :key="part">
    · <span class="count">{{ part }}</span></template
  ><template v-if="(selected ?? 0) > 1 && !selecting">
    ·
    <CommandButton command="detail.open" label="Open details" class="text-button selected">{{
      selectedCountText(selected ?? 0)
    }}</CommandButton></template
  >
</template>

<style scoped>
.count {
  white-space: nowrap;
}
</style>
