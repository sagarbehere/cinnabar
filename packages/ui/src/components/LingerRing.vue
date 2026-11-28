<script setup lang="ts">
// [UI-17] The countdown beside a task that is about to leave the view: a ring that empties.
// Paused (the task is being edited), it stays full; with reduced motion it doesn't move.
defineProps<{ running: boolean; startedAt: number | null; durationMs: number }>();
const R = 6;
const C = 2 * Math.PI * R;
</script>

<template>
  <!-- sized by `--linger-ring` (app.css), as an icon is, so it grows with the text -->
  <svg class="countdown" viewBox="0 0 16 16" aria-hidden="true">
    <circle class="track" cx="8" cy="8" :r="R" />
    <circle
      :key="startedAt ?? 'paused'"
      class="remaining"
      :class="{ running }"
      cx="8"
      cy="8"
      :r="R"
      :stroke-dasharray="C"
      :style="{ animationDuration: `${durationMs}ms`, '--c': `${C}` }"
    />
  </svg>
</template>

<style scoped>
.countdown {
  flex-shrink: 0;
  rotate: -90deg;
}

circle {
  fill: none;
  stroke-width: 2;
}

.track {
  stroke: var(--line);
}

.remaining {
  stroke: var(--mute);
  stroke-dashoffset: 0;
}

.remaining.running {
  animation-name: empty;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

@keyframes empty {
  to {
    stroke-dashoffset: var(--c);
  }
}

@media (prefers-reduced-motion: reduce) {
  .remaining.running {
    animation: none;
  }
}
</style>
