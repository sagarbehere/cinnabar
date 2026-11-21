<script setup lang="ts">
// [UI-23] [UI-80] A note in a dialog with its glyph: a warning (the phrase is the key to the data) or information.
import Icon from './Icon.vue';

defineProps<{ tone: 'warn' | 'info' }>();
</script>

<template>
  <p class="dialog-note" :class="tone" role="note">
    <Icon :name="tone === 'warn' ? 'warning' : 'info'" :size="16" class="glyph" /><span><slot /></span>
  </p>
</template>

<style scoped>
.dialog-note {
  display: flex;
  gap: 10px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  font-size: var(--text-note);
  line-height: 1.45;
}

.glyph {
  flex: none;
}

.warn {
  background: color-mix(in srgb, var(--red) 9%, var(--pane));
}

.warn .glyph {
  color: var(--red);
}

.info {
  background: var(--acc-soft);
}

.info .glyph {
  color: var(--acc);
}
</style>
