<script setup lang="ts">
// [UI-60] Help (ADR 033): read-only pages behind vertical tabs, laid out like Settings.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import type { HelpPageKey } from '../logic/screens';

// [UI-71] Creating tasks first: it's what a new user needs first (ADR 041).
const PAGES: [HelpPageKey, string][] = [['creating', 'Creating tasks'], ['syntax', 'Filter syntax'], ['keys', 'Keyboard shortcuts']];

defineProps<{ page: HelpPageKey }>();
const emit = defineEmits<{ page: [page: HelpPageKey] }>();
</script>

<template>
  <div class="help" role="region" aria-label="Help">
    <header class="top">
      <div>
        <div class="eyebrow section-label">Help</div>
        <h1 class="title screen-title">{{ PAGES.find(([k]) => k === page)?.[1] }}</h1>
      </div>
      <!-- ADR 165: the command Esc runs, closing the innermost thing open: here, Help. -->
      <CommandButton command="detail.close" label="Close help" icon class="close bare-button press-box"><Icon name="close" :size="18" /></CommandButton>
    </header>
    <div class="body">
      <nav class="subnav" aria-label="Help pages">
        <button
          v-for="[k, label] in PAGES" :key="k" type="button" class="subtab nav-tab" :class="{ on: k === page }"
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

.title {
  margin: 4px 0 0;
}

.close {
  padding: 6px;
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
  padding: 0 10px;
  text-align: left;
}

.page {
  flex: 1;
  max-width: 640px;
  overflow-y: auto;
  padding-bottom: 32px;
}
</style>
