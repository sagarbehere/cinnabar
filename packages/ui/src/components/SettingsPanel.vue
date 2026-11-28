<script setup lang="ts">
// [UI-58] [UI-65] [PROP-19] The panel beside a Settings list (R-26, ADR 106): its column, its eyebrow
// ("Your view", "Tag", "Edit property") and its title's type (`.title` in the slot), alike on every screen. On the
// phone it is a screen of its own, over its list ([UI-87], `useSettingsPart`).
import { useSettingsPart } from '../logic/settings-part';

defineProps<{ label?: string | undefined; eyebrow?: string | undefined }>();
const part = useSettingsPart();
</script>

<template>
  <section v-if="part() !== 'list'" class="settings-panel" :class="{ alone: part() === 'panel' }" :aria-label="label">
    <div v-if="eyebrow" class="eyebrow section-label">{{ eyebrow }}</div>
    <slot />
  </section>
</template>

<style scoped>
.settings-panel {
  flex: 1;
  min-width: 0;
  max-width: var(--settings-panel-w);
  box-sizing: border-box;
  padding: var(--space-2) var(--margin-screen) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  overflow-y: auto;
}

/* [UI-118] the label over the panel's title, 8px above it rather than the panel's gap: one heading */
.eyebrow {
  margin-bottom: calc(var(--space-2) - var(--space-5));
}

/* a panel taller than its room scrolls: what is in it keeps its height */
.settings-panel > :slotted(*) {
  flex-shrink: 0;
}

.settings-panel.alone {
  padding: var(--space-2) var(--space-4) var(--space-8);
}

:slotted(.title) {
  margin: calc(-1 * var(--space-3)) 0 0;
}

/* a title sharing its row with something beside it (a property's usage, a built-in field's lock): the row takes the
   title's pull-up, the title none of its own */
:slotted(.panel-head) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: calc(-1 * var(--space-3));
}

:slotted(.panel-head > .title) {
  margin: 0;
}
</style>
