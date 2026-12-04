<script setup lang="ts">
// [UI-04] [UI-49] A view's date and count, and from two tasks selected a button that opens the pane: the desktop's
// subtitle and the phone's line under the name ([UI-24], ADR 193) alike, written once (review F4 of 92ccb28).
// `lines`: the phone's two lines, the date, then the count (ADR 249), each cut with "…", so the list never moves.
import { HEADER_SEPARATOR, selectedCountText } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';

defineProps<{
  date: string;
  count?: readonly string[] | undefined;
  selected?: number | undefined;
  selecting?: boolean | undefined;
  lines?: boolean | undefined;
}>();
</script>

<template>
  <span :class="{ line: lines }">{{ date }}</span
  ><span :class="{ line: lines }"
    ><template v-for="(part, i) in count ?? []" :key="part"
      ><template v-if="i > 0 || !lines">{{ HEADER_SEPARATOR }}</template
      >{{ part }}</template
    ><template v-if="(selected ?? 0) > 1 && !selecting"
      >{{ HEADER_SEPARATOR
      }}<CommandButton command="detail.open" label="Open details" class="text-button selected press-around">{{
        selectedCountText(selected ?? 0)
      }}</CommandButton></template
    ></span
  >
</template>

<style scoped>
.line {
  display: block;
  min-width: 0;
  white-space: nowrap;
  overflow-x: clip;
  text-overflow: ellipsis;
}

/* [UI-49] ADR 249: a text line's height under a finger too, so its appearing never makes the line taller; its press
   area is still a finger's ([UI-32], `.press-around`) */
.selected {
  min-height: 0;
}
</style>
