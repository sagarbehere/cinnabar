<script setup lang="ts">
// [UI-60] Help (ADR 033): read-only pages behind vertical tabs, laid out like Settings.
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

export type HelpPageKey = 'creating' | 'syntax' | 'keys';
// [UI-71] Creating tasks first: it's what a new user needs first (ADR 041).
const PAGES: [HelpPageKey, string][] = [['creating', 'Creating tasks'], ['syntax', 'Filter syntax'], ['keys', 'Keyboard shortcuts']];

defineProps<{ page: HelpPageKey }>();
const emit = defineEmits<{ page: [page: HelpPageKey]; close: [] }>();
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <div class="help" role="region" aria-label="Help">
    <header class="top">
      <div>
        <div class="eyebrow">Help</div>
        <h1 class="title">{{ PAGES.find(([k]) => k === page)?.[1] }}</h1>
      </div>
      <button type="button" class="close" aria-label="Close help" :title="hint('Close help', 'keys:Escape')" @click="emit('close')"><Icon name="close" :size="18" /></button>
    </header>
    <div class="body">
      <nav class="subnav" aria-label="Help pages">
        <button
          v-for="[k, label] in PAGES" :key="k" type="button" class="subtab" :class="{ on: k === page }"
          :aria-current="k === page ? 'page' : undefined" @click="emit('page', k)"
        >
          {{ label }}
        </button>
      </nav>
      <div class="page"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
.help {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  flex: 1;
}

.top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding: 40px 40px 16px;
  border-bottom: 1px solid var(--line);
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.title {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 500;
}

.close {
  display: flex;
  padding: 6px;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 40px;
  box-sizing: border-box;
  padding: 16px 40px 0;
}

.subnav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 180px;
  padding-top: 16px;
}

.subtab {
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.subtab.on {
  background: var(--nav-sel);
  color: var(--ink);
  font-weight: 600;
}

.page {
  flex: 1;
  max-width: 640px;
  overflow-y: auto;
  padding-bottom: 32px;
}
</style>
