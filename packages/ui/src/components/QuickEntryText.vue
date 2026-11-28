<script setup lang="ts">
// [UI-68] [UI-71] Typed text with the parts quick entry reads tinted. The entry row draws its mirror
// with it and Help's example ([UI-71]) draws its sample, so the two look the same.
import type { QuickSpan } from '@cinnabar/core';
import { computed } from 'vue';
import { tintPieces } from '../logic/quick-entry';

const props = defineProps<{
  text: string;
  spans: readonly QuickSpan[];
  /** [CMD-43] Where a completion list hangs (a position in the text), or null. */
  anchor?: number | null | undefined;
}>();
const pieces = computed(() => tintPieces(props.text, props.spans, props.anchor ?? null));
</script>

<template>
  <template v-for="p in pieces" :key="p.start">
    <span v-if="p.anchor !== undefined" class="qe-plain"
      >{{ p.text.slice(0, p.anchor) }}<span class="qe-anchor" />{{ p.text.slice(p.anchor) }}</span
    >
    <span v-else :class="p.tint ? 'qe-tint' : 'qe-plain'" :data-start="p.start">{{ p.text }}</span>
  </template>
</template>

<style>
/* Not scoped: the entry row's own fields ([UI-70]) are tints too. */
.qe-tint {
  color: var(--acc);
  background: var(--acc-soft);
  border-radius: var(--radius-tint);
  padding: var(--space-half) 0;
}

.qe-anchor {
  display: inline-block;
  width: 0;
  height: 1lh; /* B-111: a line tall, so the completion list goes under (or above) the word's own line */
  vertical-align: top;
}
</style>
