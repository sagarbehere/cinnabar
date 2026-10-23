<script setup lang="ts">
// [UI-05] [UI-51] [UI-60] A side pane's top row (ADR 132): what the pane puts first, and its ×, which runs
// `pane.close`. The detail, bulk and help panes draw it. [UI-84] On the phone (`phone`) the pane is a screen: "‹"
// (`app.back`, ADR 172 decision 3) in the ×'s place at the top left, and a task's "⋯" menu (`menu`) at the top right.
import type { BareCommandId } from '@cinnabar/core';
import { sendRightClick } from '../logic/long-press';
import type { MenuItem } from '../logic/menu';
import CommandButton from './CommandButton.vue';
import ContextMenu from './ContextMenu.vue';
import Icon from './Icon.vue';

// `menuOpen` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state
withDefaults(defineProps<{
  closeLabel: string;
  phone?: boolean | undefined;
  /** [UI-84] The "⋯" menu's items, on the phone. */
  menu?: readonly MenuItem[] | undefined;
  /** [UI-87] Whether the store holds the "⋯" menu open (D67): Back closes it. */
  menuOpen?: boolean | undefined;
}>(), { phone: false, menu: undefined, menuOpen: undefined });
const emit = defineEmits<{ command: [id: BareCommandId]; menu: [open: boolean] }>();

/** "⋯" opens its menu as a right-click on it does, under the button: one menu component for every menu (R-26), by a tap or a key. */
function openMenu(e: MouseEvent) {
  const button = e.currentTarget as HTMLElement;
  const box = button.getBoundingClientRect();
  sendRightClick(button, box.left, box.bottom);
}
</script>

<template>
  <div class="pane-header">
    <CommandButton v-if="phone" command="app.back" class="back bare-button" aria-label="Back">‹</CommandButton>
    <slot />
    <ContextMenu v-if="phone && menu" label="Task actions" :items="menu" :open="menuOpen" @toggled="(o) => emit('menu', o)" @select="(id) => emit('command', id)">
      <button type="button" class="more bare-button" aria-label="Task actions" @click="openMenu">⋯</button>
    </ContextMenu>
    <CommandButton v-if="!phone" command="pane.close" label="Close" class="bare-button" :aria-label="closeLabel"><Icon name="close" :size="16" /></CommandButton>
  </div>
</template>

<style scoped>
.pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

/* [UI-84] touch targets, as the view's "‹ Views" ([UI-24]) */
.back,
.more {
  min-width: var(--hit-min);
  min-height: var(--hit-min);
  color: var(--acc);
  font-size: var(--text-heading);
}
</style>
