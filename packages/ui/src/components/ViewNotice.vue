<script setup lang="ts">
// [VIEW-17] A notice above the list: the task this view follows is done, in the Trash or deleted
// forever, with what can be done about it (each action is a command, ADR 044, run by its CommandButton,
// ADR 132).
import type { BareCommandId } from '@cinnabar/core';
import type { IconName } from '../logic/icons';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ message: string; icon: IconName; actions: readonly { id: BareCommandId; label: string }[] }>();
</script>

<template>
  <div class="notice" role="region" aria-label="About this view">
    <Icon :name="icon" :size="15" class="icon" />
    <span class="message">{{ message }}</span>
    <span class="actions">
      <CommandButton v-for="a in actions" :key="a.id" :command="a.id" :label="a.label" class="action">{{ a.label }}</CommandButton>
    </span>
  </div>
</template>

<style scoped>
.notice {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  margin: 4px 36px 8px 22px;
  padding: 4px 10px 4px 14px;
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
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.action {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  font-size: var(--text-note);
  cursor: pointer;
}
</style>
