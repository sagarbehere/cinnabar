<script setup lang="ts">
// [UI-81] A new version waits (ADR 147 decision 6): across the top of the whole window, pushing it down, in a calm
// tint. *Reload*, or the Mac's *Download* (ADR 219 amendment 2), and × run their commands, which the palette has too.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ text: string; download?: boolean }>();
</script>

<template>
  <div class="update" role="status" aria-label="Update">
    <span>{{ text }}</span>
    <CommandButton
      v-if="download"
      command="app.downloadUpdate"
      label="Download"
      class="button dialog-button button-primary"
      >Download</CommandButton
    >
    <CommandButton v-else command="app.update" label="Reload" class="button dialog-button button-primary"
      >Reload</CommandButton
    >
    <CommandButton command="app.hideUpdate" icon class="close bare-button press-box">
      <Icon name="close" size="s" />
    </CommandButton>
  </div>
</template>

<style scoped>
.update {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--line);
  background: var(--acc-soft);
  color: var(--ink);
  font-size: var(--text-ui);
}

.close {
  display: inline-flex;
  color: var(--mute);
}
</style>
