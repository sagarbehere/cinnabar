<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
  <div class="field">
    <span class="label">{{ label }}</span>
    <div class="value"><slot /></div>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  align-items: center;
  min-height: var(--field-row-min-h);
  border-bottom: 1px solid var(--line);
  font-size: var(--text-ui);
}

.label {
  width: var(--field-label-w);
  flex-shrink: 0;
  color: var(--mute);
}

.value {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap; /* [UI-44] a note that doesn't fit beside the value goes under it, whole, never a word wide */
  align-items: center;
  gap: var(--space-1) var(--space-3);
}
</style>
