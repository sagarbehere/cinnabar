<script setup lang="ts">
// [UI-05] [UI-51] [UI-60] A side pane's top row (ADR 132): what the pane puts first, and its ×, which runs
// `pane.close`. The detail, bulk and help panes draw it. [UI-84] On the phone (`phone`) the pane is a screen: "‹"
// (`app.back`, ADR 172 decision 3) in the ×'s place at the top left, and a task's "⋯" menu (`menu`) at the top right.
import type { BareCommandId } from '@cinnabar/core';
import type { MenuItem } from '../logic/menu';
import BarBack from './BarBack.vue';
import BarMore from './BarMore.vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

// `menuOpen` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state
withDefaults(
  defineProps<{
    closeLabel: string;
    phone?: boolean | undefined;
    /** [UI-84] The "⋯" menu's items, on the phone. */
    menu?: readonly MenuItem[] | undefined;
    /** [UI-87] Whether the store holds the "⋯" menu open (D67): Back closes it. */
    menuOpen?: boolean | undefined;
  }>(),
  { phone: false, menu: undefined, menuOpen: undefined },
);
const emit = defineEmits<{ command: [id: BareCommandId]; menu: [open: boolean] }>();
</script>

<template>
  <div class="pane-header">
    <BarBack v-if="phone" command="app.back" icon />
    <slot />
    <BarMore
      v-if="phone && menu"
      label="Task actions"
      :items="menu"
      :open="menuOpen"
      @toggled="(o) => emit('menu', o)"
      @command="(id) => emit('command', id)"
    />
    <CommandButton
      v-if="!phone"
      command="pane.close"
      label="Close"
      class="bare-button press-box"
      :aria-label="closeLabel"
      ><Icon name="close" size="s"
    /></CommandButton>
  </div>
</template>

<style scoped>
.pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
</style>
