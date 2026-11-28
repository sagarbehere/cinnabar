<script setup lang="ts">
// [VIEW-17] A notice above the list: the task this view follows is done, in the Trash or deleted
// forever, with what can be done about it (each action is a command, ADR 044, run by its CommandButton,
// ADR 132).
import type { BareCommandId } from '@cinnabar/core';
import type { IconName } from '../logic/icons';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ message: string; icon: IconName; actions: readonly BareCommandId[] }>();
</script>

<template>
  <div class="notice" role="region" aria-label="About this view">
    <Icon :name="icon" size="s" class="icon" />
    <span class="message">{{ message }}</span>
    <span class="actions wrap-row">
      <CommandButton
        v-for="id in actions"
        :key="id"
        v-slot="{ label }"
        :command="id"
        class="action button button-small"
        >{{ label }}</CommandButton
      >
    </span>
  </div>
</template>

<style scoped>
.notice {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--notice-min-h);
  margin: var(--space-1) calc(var(--margin-screen) - var(--row-pad)) var(--space-2); /* the list's edges */
  padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
  border-radius: var(--radius-row);
  background: var(--chip);
  color: var(--ink);
  font-size: var(--text-ui);
  flex-wrap: wrap;
}

.icon {
  flex: none;
  color: var(--mute);
}

.message {
  flex: 1 1 auto;
  min-width: 0;
}

.actions {
  margin-left: auto;
}

.action {
  flex: none;
}
</style>
