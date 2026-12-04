<script setup lang="ts">
// [UI-04] [UI-49] A view's date line as core's `headerLine` gives it: the date, the count, and "N selected" as a button
// that opens the pane; the desktop's subtitle and the phone's line under the name ([UI-24], ADR 193) alike, written once.
// `lines`: the phone's two lines, the date, then the count (ADR 249), each cut with "…", so the list never moves.
import { HEADER_SEPARATOR, type HeaderLine } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';

defineProps<{
  line: HeaderLine;
  lines?: boolean | undefined;
}>();
</script>

<template>
  <span :class="{ line: lines }">{{ line.date }}</span
  ><span :class="{ line: lines }"
    ><template v-for="(part, i) in line.count" :key="part"
      ><template v-if="i > 0 || !lines">{{ HEADER_SEPARATOR }}</template
      >{{ part }}</template
    ><template v-if="line.selected !== undefined"
      >{{ HEADER_SEPARATOR
      }}<CommandButton command="detail.open" label="Open details" class="text-button selected press-around">{{
        line.selected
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
