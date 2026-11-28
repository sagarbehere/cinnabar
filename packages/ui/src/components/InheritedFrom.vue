<script setup lang="ts">
// [UI-44] Where a pane's inherited value comes from: "from Plan trip", after the value (dates, flags).
defineProps<{ name: string }>();
</script>

<template>
  <span class="from">from {{ name }}</span>
</template>

<style scoped>
.from {
  margin-left: var(--space-2);
  font-size: var(--text-hint);
  color: var(--mute);
}
</style>
