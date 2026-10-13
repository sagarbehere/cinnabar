<script setup lang="ts">
// [UI-50] [UI-57] [UI-63] [CMD-01] The one right-click menu (R-26): items from the command registry,
// each with its key where it has one ([UI-61]), built by the store; it holds the keys while open
// (ADR 102). The trigger is the slot: what a right-click opens it on.
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuSeparator, ContextMenuTrigger } from 'reka-ui';
import { useMenuKeys } from '../logic/keymap';
import type { MenuItem } from '../logic/menu';

defineProps<{
  /** The menu's accessible name ("Task actions"). */
  label: string;
  /** Its items, in order; none: right-clicking opens nothing. */
  items: readonly MenuItem[];
}>();
const emit = defineEmits<{
  /** A command was chosen, by id. */
  select: [id: string];
  /** The menu closed: where the focus goes is the caller's (a chosen item may open a picker). */
  closed: [];
}>();
const menuOpened = useMenuKeys();
</script>

<template>
  <ContextMenuRoot @update:open="menuOpened">
    <ContextMenuTrigger as-child><slot /></ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent v-if="items.length" class="cm-menu" :aria-label="label" @close-auto-focus.prevent="emit('closed')">
        <template v-for="item in items" :key="item.id">
          <ContextMenuSeparator v-if="item.separator" class="cm-separator" />
          <ContextMenuItem class="cm-item" @select="emit('select', item.id)">
            <span>{{ item.label }}</span><span v-if="item.keys" class="cm-keys">{{ item.keys }}</span>
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

<style>
/* Not scoped: the menu is teleported to <body>. Classes are prefixed cm-. */
.cm-menu {
  min-width: 200px;
  padding: 4px;
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  box-shadow: var(--shadow-menu);
  font-family: var(--font-body);
  font-size: var(--text-menu);
  z-index: 50;
}

.cm-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  cursor: default;
  outline: none;
}

.cm-item[data-highlighted] {
  background: var(--row-sel);
}

.cm-keys {
  color: var(--mute);
  font-size: var(--text-menu-key);
}

.cm-separator {
  height: 1px;
  margin: 4px 6px;
  background: var(--line);
}
</style>
