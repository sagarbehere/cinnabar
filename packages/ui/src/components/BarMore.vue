<script setup lang="ts">
// [UI-24] [UI-84] A phone screen's "⋯", at its top right: its menu opens as a right-click on it does, under the button,
// so every menu is one component (R-26), by a tap or a key. Its look is `.bar-button`'s, with the back control's (R-264).
import type { BareCommandId } from '@cinnabar/core';
import { sendRightClick } from '../logic/long-press';
import type { MenuItem } from '../logic/menu';
import ContextMenu from './ContextMenu.vue';

// `open` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state (B-69)
withDefaults(
  defineProps<{
    label: string;
    items: readonly MenuItem[];
    /** [UI-87] Whether the store holds the menu open (D67): Back closes it. */
    open?: boolean | undefined;
    /** The button's look: the bars' (`.bar-button`) unless its caller draws it as its own (the view's header, R-332). */
    look?: string;
  }>(),
  { open: undefined, look: 'bar-button' },
);
const emit = defineEmits<{ command: [id: BareCommandId]; toggled: [open: boolean] }>();

function openMenu(e: MouseEvent) {
  const button = e.currentTarget as HTMLElement;
  const box = button.getBoundingClientRect();
  sendRightClick(button, box.left, box.bottom);
}
</script>

<template>
  <ContextMenu
    :label="label"
    :items="items"
    :open="open"
    @toggled="(o) => emit('toggled', o)"
    @select="(id) => emit('command', id)"
  >
    <button type="button" class="bare-button" :class="look" :aria-label="label" @click="openMenu">⋯</button>
  </ContextMenu>
</template>
