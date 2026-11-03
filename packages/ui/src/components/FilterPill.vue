<script setup lang="ts">
// [VIEW-04] Every view shows its filter. The pill only shows it; the view options button edits it (ADR 030).
import Icon from './Icon.vue';

defineProps<{ summary: string }>();
</script>

<template>
  <div class="pill" :title="`Filter: ${summary}`">
    <Icon name="filter" :size="13" :stroke="2" />
    <span>{{ summary }}</span>
  </div>
</template>

<style scoped>
.pill {
  display: flex;
  align-items: center;
  gap: 8px;
  height: max(var(--pill-h), var(--press-min)); /* [UI-32] a finger's press under one (B-78) */
  max-width: var(--pill-max-w);
  padding: 0 12px;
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
</style>
