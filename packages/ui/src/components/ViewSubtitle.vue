<script setup lang="ts">
// [UI-04] [UI-49] A view's date and count, and from two tasks selected a button that opens the pane: the desktop's
// subtitle and the phone's line under the name ([UI-24], ADR 193) alike, written once (review F4 of 92ccb28).
import { computed } from 'vue';
import CommandButton from './CommandButton.vue';

const props = defineProps<{ subtitle: string; selected?: number | undefined; selecting?: boolean | undefined }>();
/**
 * [UI-24] Where the phone's line wraps, the count ("11 tasks", after [UI-04]'s last " · ") stays on one line: a span of
 * its own that doesn't wrap, the text as given (review F1, F3 of f06a92a).
 */
const parts = computed(() => {
  const at = props.subtitle.lastIndexOf(' · ');
  return at < 0 ? { lead: '', count: props.subtitle } : { lead: props.subtitle.slice(0, at + 3), count: props.subtitle.slice(at + 3) };
});
</script>

<template>
  {{ parts.lead }}<span class="count">{{ parts.count }}</span><template v-if="(selected ?? 0) > 1 && !selecting"> · <CommandButton command="detail.open" label="Open details" class="text-button selected">{{ selected }} selected</CommandButton></template>
</template>

<style scoped>
.count {
  white-space: nowrap;
}
</style>
