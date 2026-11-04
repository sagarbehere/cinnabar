<script setup lang="ts">
// [UI-04] [UI-49] A view's date and count, and from two tasks selected a button that opens the pane: the desktop's
// subtitle and the phone's line under the name ([UI-24], ADR 193) alike, written once (review F4 of 92ccb28).
import { computed } from 'vue';
import CommandButton from './CommandButton.vue';

const props = defineProps<{ subtitle: string; selected?: number | undefined; selecting?: boolean | undefined }>();
/** [UI-24] Where the phone's line wraps, the count's number stays with its word ("11 tasks", never "11 / tasks"). */
const text = computed(() => props.subtitle.replace(/ (?=\S+$)/, '\u00a0'));
</script>

<template>
  {{ text }}<template v-if="(selected ?? 0) > 1 && !selecting"> · <CommandButton command="detail.open" label="Open details" class="text-button selected">{{ selected }} selected</CommandButton></template>
</template>
