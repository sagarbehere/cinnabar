<script setup lang="ts">
// [VIEW-04] Every view shows its filter; clicking the pill opens the view editor.
import Icon from './Icon.vue';

defineProps<{ summary: string }>();
defineEmits<{ edit: [] }>();
</script>

<template>
  <button type="button" class="pill" :title="`Filter: ${summary}`" @click="$emit('edit')">
    <Icon name="filter" :size="13" :stroke="2" />
    <span>{{ summary }}</span>
  </button>
</template>

<style scoped>
.pill {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  max-width: 420px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 12.5px;
  white-space: nowrap;
  cursor: pointer;
}

.pill span {
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
