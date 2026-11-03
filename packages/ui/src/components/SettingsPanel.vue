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
  padding: 8px 40px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
}

/* a panel taller than its room scrolls: what is in it keeps its height */
.settings-panel > :slotted(*) {
  flex-shrink: 0;
}

.settings-panel.alone {
  padding: 8px 16px 32px;
}

:slotted(.title) {
  margin: -12px 0 0;
}
</style>
