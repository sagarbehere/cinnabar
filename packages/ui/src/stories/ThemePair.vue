<script setup lang="ts">
// Renders a story variant twice: light and dark. The dark tokens hang off [data-theme='dark'],
// which works on any element, so both themes show side by side. In the phone's arrangement a frame is never wider
// than the page, and its height is the least it takes (B-97): the phone's snapshots draw the story at the phone's width
// and its phone's spacing, not cut at its desktop frame.
withDefaults(defineProps<{ width?: string; height?: string }>(), { width: 'auto', height: 'auto' });
</script>

<template>
  <div class="pair">
    <div class="theme" data-theme="light" :style="{ width, '--frame-h': height }"><slot /></div>
    <div class="theme" data-theme="dark" :style="{ width, '--frame-h': height }"><slot /></div>
  </div>
</template>

<style scoped>
.pair {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.theme {
  --frame-pad: 16px;

  position: relative;
  height: var(--frame-h);
  padding: var(--frame-pad);
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-body);
  overflow: hidden;
  transform: translateZ(0);
}

/* a side pane takes the whole frame, as AppShell gives it the whole screen on the phone */
:root[data-arrangement='phone'] .theme {
  --pane-w: 100%;

  height: auto;
  min-height: var(--frame-h);
  max-width: calc(100% - 2 * var(--frame-pad));
}
</style>
