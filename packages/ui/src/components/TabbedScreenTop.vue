<script setup lang="ts" generic="K extends string">
// [UI-64] [UI-60] A desktop screen's top, Settings' and Help's alike: its title, which never changes, the close button,
// and below the title its tabs, left-aligned with it, so they stay in one place whichever is chosen; wrapping onto a
// second line where the screen is too narrow, never past its edge. The phone's counterpart is `PhoneScreenTop`.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{
  title: string;
  /** The close button's label ("Close settings"): it runs `detail.close`, as Esc does (ADR 165). */
  closeLabel: string;
  /** What the tabs are, for a screen reader ("Settings sections", "Help pages"). */
  tabsLabel: string;
  tabs: readonly (readonly [K, string])[];
  current: K;
}>();
const emit = defineEmits<{ select: [key: K] }>();
</script>

<template>
  <header class="top">
    <div class="title-row">
      <h1 class="title screen-title">{{ title }}</h1>
      <CommandButton command="detail.close" :label="closeLabel" icon class="close bare-button press-box"
        ><Icon name="close" size="m"
      /></CommandButton>
    </div>
    <nav class="tabs wrap-row" :aria-label="tabsLabel">
      <button
        v-for="[k, label] in tabs"
        :key="k"
        type="button"
        class="tab nav-tab"
        :class="{ on: k === current }"
        :aria-current="k === current ? 'page' : undefined"
        @click="emit('select', k)"
      >
        {{ label }}
      </button>
    </nav>
  </header>
</template>

<style scoped>
.top {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-10) var(--margin-screen) var(--space-3);
  border-bottom: 1px solid var(--line);
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  margin: 0;
}

.tabs {
  /* `.wrap-row`: a narrow screen (an iPad upright) puts the last tabs on a second line, never past the edge */
  margin-left: calc(-1 * var(--space-3)); /* a tab's padding undone: the first tab's label lines up with the title */
}

.tab {
  padding: 0 var(--space-3);
}

.close {
  padding: var(--space-1);
}
</style>
