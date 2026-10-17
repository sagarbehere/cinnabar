<script setup lang="ts">
// [UI-58] [UI-65] [PROP-19] The panel beside a Settings list (R-26, ADR 106): its column, its eyebrow
// ("Your view", "Tag", "Edit property") and its title's type (`.title` in the slot), alike on every screen.
defineProps<{ label?: string | undefined; eyebrow?: string | undefined }>();
</script>

<template>
  <section class="settings-panel" :aria-label="label">
    <div v-if="eyebrow" class="eyebrow section-label">{{ eyebrow }}</div>
    <slot />
  </section>
</template>

<style scoped>
.settings-panel {
  flex: 1;
  min-width: 0;
  max-width: 760px;
  box-sizing: border-box;
  padding: 8px 40px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
}


:slotted(.title) {
  margin: -12px 0 0;
  font-family: var(--font-display);
  font-size: var(--text-panel-title);
  font-weight: 500;
}
</style>
