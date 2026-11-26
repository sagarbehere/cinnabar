<script setup lang="ts">
// [UI-60] Help (ADR 033): read-only pages behind vertical tabs, laid out like Settings.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import type { HelpPageKey } from '../logic/screens';

import { computed } from 'vue';

// [UI-71] Creating tasks first: it's what a new user needs first (ADR 041). [UI-112] Removing from this Mac last, in the Mac app
// only; [UI-116] Diagnostics last, only where the log is written (the iPhone and the iPad).
const ALL_PAGES: [HelpPageKey, string][] = [
  ['creating', 'Creating tasks'],
  ['syntax', 'Filter syntax'],
  ['keys', 'Keyboard shortcuts'],
  ['removing', 'Removing from this Mac'],
  ['diagnostics', 'Diagnostics'],
];

// `shortcuts` defaults to shown: a boolean prop left out is false in Vue, which hid the page wherever it wasn't passed
const props = withDefaults(
  defineProps<{
    page: HelpPageKey;
    removingHelp: boolean;
    diagnostics?: boolean;
    /** [UI-86] The keyboard shortcuts' page: not in the phone's arrangement, which no keyboard comes with. */
    shortcuts?: boolean;
  }>(),
  { shortcuts: true },
);
const SHOWN: Partial<Record<HelpPageKey, () => boolean>> = {
  keys: () => props.shortcuts,
  removing: () => props.removingHelp,
  diagnostics: () => props.diagnostics ?? false,
};
const PAGES = computed(() => ALL_PAGES.filter(([k]) => SHOWN[k]?.() ?? true));
/**
 * The page shown, its one owner: the one asked for while it is offered, else the first (a window gone to the phone's
 * arrangement on the shortcuts' page, a log gone): the title, the tab marked current and the slot's page agree.
 */
const shown = computed(() => (PAGES.value.some(([k]) => k === props.page) ? props.page : PAGES.value[0]![0]));
const emit = defineEmits<{ page: [page: HelpPageKey] }>();
/** The page's content, for the page shown (`shown`), which may not be the one asked for. */
defineSlots<{ default: (props: { page: HelpPageKey }) => unknown }>();
</script>

<template>
  <div class="help-screen" role="region" aria-label="Help">
    <header class="top">
      <div>
        <div class="eyebrow section-label">Help</div>
        <h1 class="title screen-title">{{ PAGES.find(([k]) => k === shown)?.[1] }}</h1>
      </div>
      <!-- ADR 165: the command Esc runs, closing the innermost thing open: here, Help. -->
      <CommandButton command="detail.close" label="Close help" icon class="close bare-button press-box"
        ><Icon name="close" :size="18"
      /></CommandButton>
    </header>
    <div class="body">
      <nav class="subnav" aria-label="Help pages">
        <button
          v-for="[k, label] in PAGES"
          :key="k"
          type="button"
          class="subtab nav-tab"
          :class="{ on: k === shown }"
          :aria-current="k === shown ? 'page' : undefined"
          @click="emit('page', k)"
        >
          {{ label }}
        </button>
      </nav>
      <div class="page"><slot :page="shown" /></div>
    </div>
  </div>
</template>

<style scoped>
.help-screen {
  container: help-screen / inline-size;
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
  min-width: var(--help-nav-min-w);
  padding-top: 16px;
}

.subtab {
  padding: 0 10px;
  text-align: left;
}

.page {
  flex: 1;
  max-width: var(--help-page-w);
  overflow-y: auto;
  padding-bottom: 32px;
}

/* B-97: too narrow for the pages' list beside the page (the phone, a narrow window): the list is a row of tabs above
   the page, wrapping if it must (a tab cut at the edge hid the chosen one), and the page takes the screen's width. 600px: the list's 180px, its gap
   and a page of a useful width. */
@container help-screen (width < 600px) {
  .top {
    padding-inline: var(--row-pad);
  }

  .body {
    flex-direction: column;
    gap: 8px;
    padding-inline: var(--row-pad);
  }

  .subnav {
    flex-flow: row wrap;
    min-width: 0;
    padding-top: 0;
  }

  .subtab {
    flex: none;
    white-space: nowrap;
  }
}
</style>
