<script setup lang="ts">
// [UI-44] Where a pane's inherited value comes from: "from Plan trip", after the value (dates, flags).
defineProps<{ name: string }>();
</script>

<template>
  <span class="from">from {{ name }}</span>
</template>

<style scoped>
.from {
  margin-left: 8px;
  font-size: var(--text-source);
  color: var(--mute);
}
</style>
