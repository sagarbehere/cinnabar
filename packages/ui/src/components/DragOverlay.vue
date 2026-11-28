<script setup lang="ts">
// What floats while a task is dragged ([UI-18], [UI-19]): the ghost under the pointer, the
// "Drop to apply" callout beside a sidebar view, and the hint pill at the bottom. [UI-115] A view's or a sidebar group's
// drag in the sidebar: its ghost `bare` (no task's circle) and its hint. Both stay inside the window ([UI-18]): the
// ghost moved left near the right edge (`keptInside`), the hint wrapping.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { keptInside } from '../logic/kept-inside';
import type { Chip as ChipData } from '../logic/format';
import Chip from './Chip.vue';

const props = defineProps<{
  ghost: { title: string; chips: readonly ChipData[]; count: number; x: number; y: number; bare?: boolean };
  callout?: { text: string; x: number; y: number } | null | undefined;
  /** Hint pill parts, separated by dots; `strong` is emphasised, `joined` follows the previous part without a dot. */
  hint: { text: string; strong?: boolean; joined?: boolean }[];
}>();

const box = ref<HTMLElement | null>(null);
/** The ghost's drawn width and the window's, and the edge kept from its sides (`--overlay-edge`). */
const size = ref({ ghost: 0, window: 0, edge: 0 });
const measure = () => {
  const el = box.value;
  if (el)
    size.value = {
      ghost: el.offsetWidth,
      window: el.parentElement?.clientWidth ?? 0, // the overlay's, which the ghost's cap is a share of
      edge: parseFloat(getComputedStyle(el).getPropertyValue('--overlay-edge')),
    };
};
let resized: ResizeObserver | undefined;
onMounted(() => {
  resized = new ResizeObserver(measure); // its title or chips change its width; the window's, its cap
  if (box.value) resized.observe(box.value);
  window.addEventListener('resize', measure);
});
onBeforeUnmount(() => {
  resized?.disconnect();
  window.removeEventListener('resize', measure);
});
const left = computed(() =>
  size.value.window ? keptInside(props.ghost.x, size.value.ghost, size.value.window, size.value.edge) : props.ghost.x,
);
</script>

<template>
  <div class="overlay" aria-hidden="true">
    <div ref="box" class="ghost" :style="{ transform: `translate(${left}px, ${ghost.y}px)` }">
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
  gap: var(--space-3);
  max-width: min(var(--ghost-max-w), 100% - 2 * var(--overlay-edge)); /* of the overlay: the width its clamp reads */
  height: var(--ghost-h);
  padding: 0 var(--space-4);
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
  flex-shrink: 0;
  gap: var(--space-2);
  margin-left: var(--space-3);
}

.callout {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: var(--callout-w);
  padding: var(--space-3) var(--space-4);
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
  flex-wrap: wrap;
  justify-content: center;
  gap: 0 var(--space-3);
  width: max-content;
  max-width: calc(
    100% - 2 * var(--overlay-edge)
  ); /* of the window it is fixed in, as the ghost's: no scrollbar counted */
  transform: translateX(-50%);
  padding: var(--space-2) var(--space-5);
  border-radius: var(--radius-pill);
  background: var(--toast);
  color: color-mix(in srgb, var(--toast-ink) 70%, var(--toast));
  font-size: var(--text-ui);
  text-align: center;
  pointer-events: none;
}

.hint strong {
  color: var(--toast-ink);
  font-weight: var(--weight-strong);
}

.sep {
  opacity: 0.6;
}
</style>
