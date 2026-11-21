<script setup lang="ts">
// [UI-81] A new version waits (ADR 147 decision 6): across the top of the whole window, pushing it down, in a calm
// tint. *Reload* and × run their commands, which the palette has too.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ text: string }>();
</script>

<template>
  <div class="update" role="status" aria-label="Update">
    <span>{{ text }}</span>
    <CommandButton command="app.update" label="Reload" class="button dialog-button button-primary"
      >Reload</CommandButton
    >
    <CommandButton command="app.hideUpdate" icon class="close bare-button press-box">
      <Icon name="close" :size="15" />
    </CommandButton>
  </div>
</template>

<style scoped>
.update {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 8px 16px;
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
