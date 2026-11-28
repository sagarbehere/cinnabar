<script setup lang="ts">
// [UI-23] [UI-80] A note in a dialog with its glyph: a warning (the phrase is the key to the data) or information.
import Icon from './Icon.vue';

defineProps<{ tone: 'warn' | 'info' }>();
</script>

<template>
  <p class="dialog-note" :class="tone" role="note">
    <Icon :name="tone === 'warn' ? 'warning' : 'info'" size="s" class="glyph" /><span><slot /></span>
  </p>
</template>

<style scoped>
.dialog-note {
  display: flex;
  gap: var(--space-3);
  margin: var(--space-3) 0 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  font-size: var(--text-note);
  line-height: var(--leading-reading);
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
