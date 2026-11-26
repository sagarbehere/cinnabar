<script setup lang="ts">
// [UI-60] Help (ADR 033): read-only pages behind vertical tabs, laid out like Settings; on the phone ([UI-87]), as Settings
// there, a list of its pages, each opening its page as a screen over the list, with "‹ Help" at its top left.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import PhoneScreenList from './PhoneScreenList.vue';
import PhoneScreenTop from './PhoneScreenTop.vue';
import { helpPages, helpScreensUnder, type HelpPageKey, type HelpPhoneScreen } from '../logic/screens';

import { computed, nextTick, ref, watch } from 'vue';

// `shortcuts` defaults to shown: a boolean prop left out is false in Vue, which hid the page wherever it wasn't passed
const props = withDefaults(
  defineProps<{
    page: HelpPageKey;
    diagnostics?: boolean;
    /** [UI-86] The keyboard shortcuts' page: not in the phone's arrangement, which no keyboard comes with. */
    shortcuts?: boolean;
    /** [UI-87] On the phone, which of its screens is on top; null on the desktop, which shows the tabs and a page. */
    phoneScreen?: HelpPhoneScreen | null | undefined;
  }>(),
  { shortcuts: true, phoneScreen: null },
);
const PAGES = computed(() => helpPages({ shortcuts: props.shortcuts, diagnostics: props.diagnostics ?? false }));
/**
 * The page shown, its one owner: the one asked for while it is offered, else the first (a window gone to the phone's
 * arrangement on the shortcuts' page, a log gone): the title, the tab marked current and the slot's page agree.
 */
const shown = computed(() => (PAGES.value.some(([k]) => k === props.page) ? props.page : PAGES.value[0]![0]));
const emit = defineEmits<{ page: [page: HelpPageKey] }>();
/** The title of the page shown. */
const title = computed(() => PAGES.value.find(([k]) => k === shown.value)?.[1]);

/**
 * [UI-87] A Help screen coming up on the phone takes the focus, as Settings' do: a page at its "‹", going back to the
 * list, the row of the page it showed.
 */
const top = ref<{ focus: () => void }>();
const list = ref<{ focus: (page: HelpPageKey) => void }>();
watch(
  () => props.phoneScreen,
  async (now, was) => {
    if (!now || !was || now === was) return;
    await nextTick();
    if (helpScreensUnder(now) > helpScreensUnder(was)) top.value?.focus();
    else list.value?.focus(shown.value);
  },
);
/** The page's content, for the page shown (`shown`), which may not be the one asked for. */
defineSlots<{ default: (props: { page: HelpPageKey }) => unknown }>();
</script>

<template>
  <div class="help-screen" role="region" aria-label="Help">
    <template v-if="phoneScreen">
      <PhoneScreenTop
        ref="top"
        :under="phoneScreen === 'page' ? 'Help' : undefined"
        :title="phoneScreen === 'page' ? title : 'Help'"
      />
      <PhoneScreenList
        v-if="phoneScreen === 'pages'"
        ref="list"
        label="Help pages"
        :rows="PAGES"
        @open="(k) => emit('page', k)"
      />
      <div v-else class="page phone"><slot :page="shown" /></div>
    </template>
    <header v-else class="top">
      <div>
        <div class="eyebrow section-label">Help</div>
        <h1 class="title screen-title">{{ title }}</h1>
      </div>
      <!-- ADR 165: the command Esc runs, closing the innermost thing open: here, Help. -->
      <CommandButton command="detail.close" label="Close help" icon class="close bare-button press-box"
        ><Icon name="close" size="m"
      /></CommandButton>
    </header>
    <div v-if="!phoneScreen" class="body">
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

/* [UI-87] A page as its own screen on the phone: the screen's width, scrolled under its bar. */
.page.phone {
  max-width: none;
  padding-inline: var(--row-pad);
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
