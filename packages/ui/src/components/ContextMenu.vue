<script setup lang="ts">
// [UI-50] [UI-57] [UI-63] [CMD-01] The one right-click menu (R-26): items from the command registry,
// each with its key where it has one ([UI-61]), built by the store; it holds the keys while open
// (ADR 102). The trigger is the slot: what a right-click, or a long-press on a touch screen, opens it on.
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuSeparator, ContextMenuTrigger, injectContextMenuRootContext } from 'reka-ui';
import { defineComponent, watch, watchEffect } from 'vue';
import { useMenuKeys } from '../logic/keymap';
import type { BareCommandId } from '@cinnabar/core';
import type { MenuItem } from '../logic/menu';

const props = defineProps<{
  /** The menu's accessible name ("Task actions"). */
  label: string;
  /** Its items, in order; none: right-clicking opens nothing. */
  items: readonly MenuItem[];
}>();
const emit = defineEmits<{
  /** A command was chosen, by id. */
  select: [id: BareCommandId];
  /** The menu closed: where the focus goes is the caller's (a chosen item may open a picker). */
  closed: [];
}>();
const menuOpened = useMenuKeys();

/** [UI-50] Where a touch or pen press landed, while it is held: Reka opens the menu on its own timer at a long-press. */
let press: { target: EventTarget; x: number; y: number } | null = null;
const pressed = (e: PointerEvent) => void (press = e.pointerType === 'mouse' ? null : { target: e.target as EventTarget, x: e.clientX, y: e.clientY });
const released = () => void (press = null);

/**
 * [UI-50] [UI-57] [UI-63] R-206: iOS fires no `contextmenu` at a long-press, so the menu Reka opens would act on whatever was
 * selected before. When a touch press opens it, the pressed element gets the `contextmenu` a right-click sends, at the
 * press's point: the caller's handler selects the row there (or refuses it, outside the rows: the menu then closes), the
 * one path a right-click takes.
 */
const LongPressAsRightClick = defineComponent(() => {
  const root = injectContextMenuRootContext();
  watch(root.open, (open) => {
    if (!open || !press) return;
    const { target, x, y } = press;
    press = null;
    const taken = target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    if (!taken) root.onOpenChange(false);
  });
  return () => null;
});

/**
 * The root is open only while it has items: Reka's root can't be held closed, so this closes it at once when
 * it opens with none or its items go (OQ-23: the sidebar's has none while the view editor asks about its
 * changes). Otherwise an empty menu holds the keys and shows later at the old pointer, for another view.
 */
const ClosedWhenEmpty = defineComponent(() => {
  const root = injectContextMenuRootContext();
  watchEffect(() => {
    if (root.open.value && !props.items.length) root.onOpenChange(false);
  });
  return () => null;
});
</script>

<template>
  <ContextMenuRoot @update:open="menuOpened">
    <ClosedWhenEmpty />
    <LongPressAsRightClick />
    <ContextMenuTrigger as-child @pointerdown.capture="pressed" @pointerup.capture="released" @pointercancel.capture="released"><slot /></ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent v-if="items.length" class="cm-menu popover" :aria-label="label" @close-auto-focus.prevent="emit('closed')">
        <template v-for="item in items" :key="item.id">
          <ContextMenuSeparator v-if="item.separator" class="cm-separator" />
          <ContextMenuItem class="cm-item list-item" @select="emit('select', item.id)">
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
  font-size: var(--text-menu);
}

.cm-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 30px;
  padding: 0 10px;
  cursor: default;
  outline: none;
}

.cm-keys {
  color: var(--mute);
  font-size: var(--text-key);
}

.cm-separator {
  height: 1px;
  margin: 4px 6px;
  background: var(--line);
}
</style>
