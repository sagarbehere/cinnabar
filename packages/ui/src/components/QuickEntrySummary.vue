<script setup lang="ts">
// [UI-68] [UI-71] [CMD-44] The line under typed text that says what Enter will create (or save, when
// editing a task in its row). The entry row and Help's example both show it.
import type { QuickSummary } from '../logic/quick-entry';

defineProps<{
  summary: QuickSummary;
  /** [CMD-44] Editing a task in its row: "Saves". */
  editing?: boolean;
}>();
</script>

<template>
  <div class="qe-summary">
    <template v-if="summary.title">{{ editing ? 'Saves ' : 'Creates ' }}<span class="qe-k">“{{ summary.title }}”</span></template>
    <span v-else class="qe-k">Needs a title</span>
    <template v-for="(p, i) in summary.parts" :key="i">{{ ' · ' }}<span v-if="p.label">{{ `${p.label} ` }}</span><span :class="p.kind === 'tag' ? 'qe-tag' : p.kind === 'kept' ? '' : 'qe-k'">{{ p.value }}</span></template>
  </div>
</template>

<style scoped>
.qe-summary {
  padding: 0 4px 6px;
  /* stylelint-disable-next-line declaration-property-value-allowed-list -- moved unchanged from EntryField.vue; tokens.css has no type scale yet, and choosing one is R-32's */
  font-size: 13px;
  color: var(--mute);
  white-space: normal;
}

.qe-k {
  color: var(--ink);
}

.qe-tag {
  color: var(--acc);
}
</style>
