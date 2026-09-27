<script setup lang="ts">
// Renders a story variant twice: light and dark. The dark tokens hang off [data-theme='dark'],
// which works on any element, so both themes show side by side.
withDefaults(defineProps<{ width?: string; height?: string }>(), { width: 'auto', height: 'auto' });
</script>

<template>
  <div class="pair">
    <div class="theme" data-theme="light" :style="{ width, height }"><slot /></div>
    <div class="theme" data-theme="dark" :style="{ width, height }"><slot /></div>
  </div>
</template>

<style scoped>
.pair {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.theme {
  position: relative;
  padding: 16px;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-body);
  overflow: hidden;
  transform: translateZ(0);
}
</style>
