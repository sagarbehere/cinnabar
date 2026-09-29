<script setup lang="ts">
// [UI-60] A help page in the right-hand pane, beside the list (read while you type).
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

defineProps<{ title: string; lead?: string | undefined }>();
const emit = defineEmits<{ close: [] }>();
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <section class="pane" role="region" :aria-label="`Help: ${title}`">
    <div class="head">
      <span class="eyebrow">Help</span>
      <button type="button" class="close" aria-label="Close help" :title="hint('Close help', 'keys:Escape')" @click="emit('close')"><Icon name="close" :size="16" /></button>
    </div>
    <h2 class="title">{{ title }}</h2>
    <p v-if="lead" class="lead">{{ lead }}</p>
    <slot />
  </section>
</template>

<style scoped>
.pane {
  width: 408px;
  flex-shrink: 0;
  box-sizing: border-box;
  overflow-y: auto;
  padding: 28px 32px;
  border-left: 1px solid var(--line);
  background: var(--pane);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.close {
  display: flex;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.title {
  margin: 8px 0 4px;
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 500;
}

.lead {
  margin: 0 0 4px;
  font-size: 13.5px;
  color: var(--mute);
}
</style>
