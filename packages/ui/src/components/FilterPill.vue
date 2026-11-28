<script setup lang="ts">
// [VIEW-04] Every view shows its filter. The pill shows it; the view options button edits it (ADR 030). [UI-04] ADR 212's
// amendment, point 11: its grouping ("by priority") is a button that opens *Group this view by* (the command *Group by…*).
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{
  summary: string;
  /** The grouping in the pill's words (core's `groupByWords`); none ungrouped, or for a view that needs repair. */
  grouping?: string | undefined;
}>();
</script>

<template>
  <div class="pill" :title="`Filter: ${summary}`">
    <Icon name="filter" size="xs" :stroke="2" />
    <span>{{ summary }}</span>
    <template v-if="grouping">
      <span aria-hidden="true">·</span>
      <CommandButton command="view.groupBy" class="pill-group bare-button press-box">{{ grouping }}</CommandButton>
    </template>
  </div>
</template>

<style scoped>
.pill {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: max(var(--pill-h), var(--press-min)); /* [UI-32] a finger's press under one (B-78) */
  max-width: var(--pill-max-w);
  padding: 0 var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: var(--text-chip);
  white-space: nowrap;
  box-sizing: border-box;
  cursor: default;
}

.pill span {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* the grouping: the pill's text, a button by its pointer and its underline on hover */
.pill-group {
  display: inline-flex; /* [UI-32] `.press-box`'s box, a finger's press under one */
  flex-shrink: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.pill-group:hover {
  color: var(--ink);
  text-decoration: underline;
}
</style>
