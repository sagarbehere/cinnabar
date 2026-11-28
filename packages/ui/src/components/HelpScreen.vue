<script setup lang="ts">
// [UI-60] Help (ADR 033): read-only pages behind tabs, with Settings' top (the title "Help", never changing, its pages'
// tabs below it); on the phone ([UI-87]), as Settings there, a list of its pages, each opening its page as a screen over
// the list, with "‹ Help" at its top left.
import PhoneScreenList from './PhoneScreenList.vue';
import PhoneScreenTop from './PhoneScreenTop.vue';
import TabbedScreenTop from './TabbedScreenTop.vue';
import { helpDepth, helpPages, type HelpPageKey, type HelpPhoneScreen } from '../logic/screens';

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
    /** [UI-117] The title of a page under the page shown (About's Licence), shown over it; none: the page itself. */
    subpage?: string | null | undefined;
  }>(),
  { shortcuts: true, phoneScreen: null, subpage: null },
);
const PAGES = computed(() => helpPages({ shortcuts: props.shortcuts, diagnostics: props.diagnostics ?? false }));
/**
 * The page shown, its one owner: the one asked for while it is offered, else the first (a window gone to the phone's
 * arrangement on the shortcuts' page, a log gone): the title, the tab marked current and the slot's page agree.
 */
const shown = computed(() => (PAGES.value.some(([k]) => k === props.page) ? props.page : PAGES.value[0]![0]));
const emit = defineEmits<{ page: [page: HelpPageKey] }>();
/** The title of the page shown. */
const pageTitle = computed(() => PAGES.value.find(([k]) => k === shown.value)?.[1]);
/** [UI-117] The phone screen's title: a page under the page shown, else the page. */
const title = computed(() => props.subpage ?? pageTitle.value);
/** [UI-87] How deep the phone's screen is: Help's list, a page, or a page under it ([UI-117]). */
const depth = computed(() => (props.phoneScreen ? helpDepth(props.phoneScreen, Boolean(props.subpage)) : 0));

/**
 * [UI-87] A Help screen coming up on the phone takes the focus, as Settings' do: a page at its "‹", going back to the
 * list, the row of the page it showed.
 */
const top = ref<{ focus: () => void }>();
const list = ref<{ focus: (page: HelpPageKey) => void }>();
watch(
  () => [props.phoneScreen, depth.value] as const,
  async ([screen, now], [wasScreen, was]) => {
    if (!screen || !wasScreen || now === was) return;
    await nextTick();
    // deeper, or back to a page from one under it ([UI-117]): its "‹"; back to the list: the page's row
    if (screen === 'page') top.value?.focus();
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
        :under="phoneScreen === 'page' ? (subpage ? pageTitle : 'Help') : undefined"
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
    <template v-else>
      <!-- [UI-60] Always "Help", with the pages' tabs on their own line, as Settings' ([UI-64]). -->
      <TabbedScreenTop
        title="Help"
        close-label="Close help"
        tabs-label="Help pages"
        :tabs="PAGES"
        :current="shown"
        @select="(k) => emit('page', k)"
      />
      <div class="body">
        <div class="page">
          <!-- [UI-117] A page under the page shown (About's Licence) is headed with its name, "‹ About" above it going
               back, as the page's tab does. -->
          <template v-if="subpage">
            <button type="button" class="subpage-back bare-button press-box" @click="emit('page', shown)">
              ‹ {{ pageTitle }}
            </button>
            <h2 class="subpage-title panel-title">{{ subpage }}</h2>
          </template>
          <slot :page="shown" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.help-screen {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  flex: 1;
}

.body {
  /* The whole area under the tabs scrolls, so the scrollbar is at the window's edge and the wheel works anywhere in
     it; the page keeps a reading width inside it. */
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  box-sizing: border-box;
  padding: var(--space-4) var(--margin-screen) 0;
}

.page {
  max-width: var(--help-page-w);
  padding-bottom: var(--space-8);
}

.subpage-back {
  /* as a tab's label (`.nav-tab`): the controls' size, muted; its padding as the tabs' own, the label lined up with the heading */
  margin-left: -14px;
  padding: var(--space-half) var(--space-3);
  color: var(--mute);
  font: inherit;
  font-size: var(--text-ui);
}

.subpage-title {
  margin: var(--space-1) 0 var(--space-4);
}

/* [UI-87] A page as its own screen on the phone: the screen's width, scrolled under its bar. */
.page.phone {
  flex: 1;
  min-height: 0;
  max-width: none;
  overflow-y: auto;
  padding-inline: var(--margin-screen);
}
</style>
