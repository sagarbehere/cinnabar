<script setup lang="ts">
// [UI-50] [UI-57] [UI-63] [CMD-01] The one right-click menu (R-26): items from the command registry,
// each with its key where it has one ([UI-61]), built by the store; it holds the keys while open
// (ADR 102). The trigger is the slot: what a right-click, or a long-press on a touch screen, opens it on.
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
  injectContextMenuRootContext,
} from 'reka-ui';
import { defineComponent, onBeforeUnmount, watchEffect } from 'vue';
import { useShownPadding } from '../logic/keyboard-inset';
import { useCommand } from '../logic/key-hints';
import { useMenuKeys } from '../logic/keymap';
import { longPressAsRightClick, rightClickWhenReady, type Press } from '../logic/long-press';
import { useDismissOnPressOutside } from '../logic/layer-dismiss';
import { NEVER_MS, windowTimers } from '../logic/timing';
import type { BareCommandId } from '@cinnabar/core';
import type { MenuItem } from '../logic/menu';

// `open` defaults to undefined, not false: Vue reads an omitted boolean prop as false, which would close every menu that has no owner
const props = withDefaults(
  defineProps<{
    /** The menu's accessible name ("Task actions"). */
    label: string;
    /** Its items, in order; none: right-clicking opens nothing. */
    items: readonly MenuItem[];
    /** [UI-87] D67: false when its owner (the store's `menu`) has closed it, as Back does; left out, the menu keeps its own state. */
    open?: boolean | undefined;
    /** [UI-50] ADR 191: a press whose hold the trigger's content handles itself (a task row under a finger lifts): no long-press here. */
    holdsOwn?: ((e: Press) => boolean) | undefined;
    /** [UI-50] [UI-83] B-149: a long-press's element: resolves once what it is on is selected and, on the phone, painted so; the menu opens then. Left out, or undefined for that element, at once. */
    beforeMenu?: ((target: EventTarget) => Promise<void> | undefined) | undefined;
  }>(),
  { open: undefined, holdsOwn: undefined, beforeMenu: undefined },
);
const emit = defineEmits<{
  /** A command was chosen, by id. */
  select: [id: BareCommandId];
  /** The menu closed: where the focus goes is the caller's (a chosen item may open a picker). */
  closed: [];
  /** The menu opened or closed ([UI-50]: the list starts no drag while it is open). */
  toggled: [open: boolean];
}>();
const menuOpened = useMenuKeys();
const { dangerOf } = useCommand(); // [UI-50] ADR 104: an item whose command deletes looks so, in every menu
const shown = useShownPadding(); // [UI-88] B-81: placed below the top inset, above the keyboard

/**
 * Whether it is open, as last reported: a menu that goes while open (its trigger replaced as an item runs, its screen
 * gone) reports itself closed, so its owner never counts a menu nobody can see or close (D80: *Select* swaps "⋯" for
 * *Done* before Reka reports the close).
 */
let shownOpen = false;
function toggled(open: boolean) {
  shownOpen = open;
  menuOpened(open);
  emit('toggled', open);
}
onBeforeUnmount(() => {
  if (shownOpen) toggled(false);
});

/** [UI-50] R-206: a long-press is a right-click, sent before any menu opens, so the caller selects the row pressed first. */
const menuLater = rightClickWhenReady(); // B-149: sent once what was pressed is selected; a new press drops it
const press = longPressAsRightClick(
  windowTimers,
  (target, x, y) => menuLater.send(props.beforeMenu?.(target), target, x, y),
  (e) => props.holdsOwn?.(e) ?? false,
);
const stopDropping = menuLater.listen(window);
onBeforeUnmount(() => (press.dispose(), stopDropping()));

/**
 * The root is open only while it has items, and while its owner holds it open (`open`): Reka's root can't be held
 * closed, so this closes it at once when it opens with none or its items go (OQ-23: the sidebar's has none while the
 * view editor asks about its changes), or when its owner closes it (Back, D67). Otherwise an empty menu holds the keys
 * and shows later at the old pointer, for another view.
 */
const ClosedWhenEmpty = defineComponent(() => {
  const root = injectContextMenuRootContext();
  watchEffect(() => {
    if (root.open.value && (!props.items.length || props.open === false)) root.onOpenChange(false);
  });
  return () => null;
});

/** [UI-50] B-107: a press elsewhere only closes the menu; Reka's own close let the press's click through. */
const DismissedOnPressOutside = defineComponent(() => {
  const root = injectContextMenuRootContext();
  useDismissOnPressOutside(
    () => root.open.value,
    () => root.onOpenChange(false),
  );
  return () => null;
});
</script>

<template>
  <!-- Reka's own long-press never fires (NEVER_MS): ours sends the right-click instead (R-206). -->
  <ContextMenuRoot :press-open-delay="NEVER_MS" @update:open="toggled">
    <ClosedWhenEmpty />
    <DismissedOnPressOutside />
    <ContextMenuTrigger
      as-child
      class="no-select"
      @pointerdown.capture="press.down"
      @pointermove.capture="press.move"
      @pointerup.capture="press.up"
      @pointercancel.capture="press.up"
      @contextmenu.capture="(e: MouseEvent) => e.isTrusted && press.native(e)"
    >
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        v-if="items.length"
        class="cm-menu popover"
        :aria-label="label"
        :collision-padding="shown()"
        @close-auto-focus.prevent="emit('closed')"
      >
        <template v-for="item in items" :key="item.id">
          <ContextMenuSeparator v-if="item.separator" class="cm-separator" />
          <ContextMenuItem
            class="cm-item list-item"
            :class="{ 'cm-danger': dangerOf(item.id) }"
            :disabled="item.disabled === true"
            @select="emit('select', item.id)"
          >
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
  min-width: var(--menu-min-w);
  /* [UI-88] B-81: within what is shown, scrolling */
  max-height: min(var(--reka-context-menu-content-available-height), var(--shown-h));
  overflow-y: auto;
  font-size: var(--text-menu);
}

.cm-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  height: var(--menu-item-h);
  padding: 0 var(--space-2);
  cursor: default;
  outline: none;
}

.cm-danger {
  color: var(--red);
}

.cm-item[data-disabled] {
  color: var(--mute);
}

.cm-keys {
  color: var(--mute);
  font-size: var(--text-key);
}

.cm-separator {
  height: var(--hairline);
  margin: var(--space-1) var(--space-2);
  background: var(--line);
}
</style>
