<script setup lang="ts">
// [UI-68] [UI-71] [CMD-44] The line under typed text that says what Enter will create (or save, when
// editing a task in its row). The entry row and Help's example both show it.
import { computed } from 'vue';
import { summaryLead, type QuickSummary } from '../logic/quick-entry';

const props = defineProps<{
  summary: QuickSummary;
  /** [CMD-44] Editing a task in its row: "Saves". */
  editing?: boolean;
}>();
const lead = computed(() => summaryLead(props.editing === true));
</script>

<template>
  <div class="qe-summary">
    <template v-if="summary.title"
      >{{ `${lead.verb} ` }}<span class="qe-k">“{{ summary.title }}”</span></template
    >
    <span v-else-if="summary.title !== null" class="qe-k">{{ lead.noTitle }}</span>
    <!-- [CMD-29] nothing typed yet (title null): the group's value alone, with no lead -->
    <template v-for="(p, i) in summary.parts" :key="i"
      >{{ summary.title === null && i === 0 ? '' : ' · ' }}<span v-if="p.label">{{ `${p.label} ` }}</span
      ><span :class="p.kind === 'tag' ? 'qe-tag' : p.kind === 'kept' || p.kind === 'problem' ? '' : 'qe-k'">{{
        p.value
      }}</span></template
    >
  </div>
</template>

<style scoped>
.qe-summary {
  padding: 0 var(--space-1) var(--space-1);
  font-size: var(--text-note);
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
