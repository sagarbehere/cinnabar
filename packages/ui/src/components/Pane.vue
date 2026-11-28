<script setup lang="ts">
// [UI-05] [UI-51] [UI-60] The right-hand pane beside the list (Q12, ADR 068 decision 5): one
// `complementary` landmark, 408px wide, for a task's details, several tasks' and a help page. A pane
// that stacks its parts sets its own layout on this root.
defineProps<{ label: string }>();
</script>

<template>
  <aside class="side-pane" :aria-label="label"><slot /></aside>
</template>

<style scoped>
.side-pane {
  width: var(--pane-w);
  flex-shrink: 0;
  box-sizing: border-box;
  padding: var(--margin-pane);
  background: var(--pane);
  border-left: var(--pane-rule) solid var(--line);
  overflow-y: auto;
}
</style>
