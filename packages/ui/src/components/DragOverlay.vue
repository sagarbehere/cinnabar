<script setup lang="ts">
// What floats while a task is dragged ([UI-18], [UI-19]): the ghost under the pointer, the
// "Drop to apply" callout beside a sidebar view, and the hint pill at the bottom. [UI-115] A view's or a sidebar group's
// drag in the sidebar: its ghost `bare` (no task's circle) and its hint.
import type { Chip as ChipData } from '../logic/format';
import Chip from './Chip.vue';

defineProps<{
  ghost: { title: string; chips: readonly ChipData[]; count: number; x: number; y: number; bare?: boolean };
  callout?: { text: string; x: number; y: number } | null | undefined;
  /** Hint pill parts, separated by dots; `strong` is emphasised, `joined` follows the previous part without a dot. */
  hint: { text: string; strong?: boolean; joined?: boolean }[];
}>();
</script>

<template>
  <div class="overlay" aria-hidden="true">
    <div class="ghost" :style="{ transform: `translate(${ghost.x}px, ${ghost.y}px)` }">
      <span v-if="!ghost.bare" class="circle" />
      <span class="title">{{ ghost.title }}</span>
      <span v-if="ghost.count > 1" class="more">+{{ ghost.count - 1 }}</span>
      <span class="chips"><Chip v-for="(c, i) in ghost.chips" :key="i" :chip="c" /></span>
    </div>
    <div v-if="callout" class="callout" :style="{ left: `${callout.x}px`, top: `${callout.y}px` }">
      <span class="callout-title section-label">Drop to apply</span>
      <span class="callout-text">{{ callout.text }}</span>
    </div>
  </div>
  <div class="hint" role="status" aria-label="Drop hint">
    <template v-for="(h, i) in hint" :key="i">
      <span v-if="i && !h.joined" class="sep">·</span><strong v-if="h.strong">{{ h.text }}</strong
      ><span v-else>{{ h.text }}</span>
    </template>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: var(--layer-drag);
  pointer-events: none;
}

.ghost {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: var(--ghost-max-w);
  height: var(--ghost-h);
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--bg);
  box-shadow: var(--shadow-drag);
  font-size: var(--text-body);
  color: var(--ink);
  rotate: -1deg;
}

.circle {
  width: var(--circle);
  height: var(--circle);
  flex-shrink: 0;
  border: 1.5px solid var(--mute);
  border-radius: 50%;
}

.title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more {
  font-size: var(--text-note);
  color: var(--mute);
}

.chips {
  display: flex;
  gap: 6px;
  margin-left: 12px;
}

.callout {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: var(--callout-w);
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--bg);
  box-shadow: var(--shadow-callout);
}

.callout-text {
  font-size: var(--text-ui);
}

.hint {
  position: fixed;
  bottom: 28px;
  left: 50%;
  z-index: var(--layer-drag-callout);
  display: flex;
  gap: 10px;
  transform: translateX(-50%);
  padding: 10px 22px;
  border-radius: var(--radius-pill);
  background: var(--toast);
  color: color-mix(in srgb, var(--toast-ink) 70%, var(--toast));
  font-size: var(--text-ui);
  white-space: nowrap;
  pointer-events: none;
}

.hint strong {
  color: var(--toast-ink);
  font-weight: 600;
}

.sep {
  opacity: 0.6;
}
</style>
