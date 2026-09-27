<script setup lang="ts">
// Desktop layout: sidebar | main list | detail pane (ADR 009).
</script>

<template>
  <div class="shell">
    <slot name="sidebar" />
    <main class="main"><slot /></main>
    <slot name="detail" />
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  height: 100%;
  background: var(--bg);
  color: var(--ink);
  overflow: hidden;
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
</style>
