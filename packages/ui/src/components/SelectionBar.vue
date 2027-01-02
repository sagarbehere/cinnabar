<script setup lang="ts" generic="K extends BareCommandId">
// [UI-85] D80, D96: the selection mode's bar, in the floating +'s place: above the home indicator on the phone, at the
// bottom of the list's column in the desktop's arrangement (`inColumn`, an iPad under a finger): how many tasks are
// selected, then the store's items (Complete, Move to…, Delete, More), each a finger's press, none with nothing selected.
import type { BareCommandId } from '@cinnabar/core';
import { useCommand } from '../logic/key-hints';
import type { MenuItem } from '../logic/menu';

defineProps<{
  /** How many are selected, in core's words (`selectedTasksText`). */
  text: string;
  items: readonly (MenuItem & { id: K })[];
  /** Nothing is selected: the items can't be pressed. */
  none: boolean;
  /** D96: in the desktop's arrangement, at the bottom of the list's column (`AppShell`'s main), not across the window. */
  inColumn?: boolean | undefined;
}>();
const emit = defineEmits<{ command: [id: K] }>();
const { dangerOf } = useCommand(); // ADR 104: an item whose command deletes looks so
</script>

<template>
  <div class="selection-bar" :class="{ 'in-column': inColumn }" role="group" aria-label="Selected tasks">
    <span class="count" role="status">{{ text }}</span>
    <span class="actions">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="text-button action"
        :class="{ danger: dangerOf(item.id) }"
        :disabled="none"
        @click="emit('command', item.id)"
      >
        {{ item.label }}
      </button>
    </span>
  </div>
</template>

<style scoped>
.selection-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: var(--layer-float);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: var(--row-pad);
  padding: 0 calc(var(--row-pad) + var(--safe-right)) var(--screen-bottom) calc(var(--row-pad) + var(--safe-left));
  border-top: 1px solid var(--line);
  background: var(--bg);
}

.selection-bar.in-column {
  position: absolute; /* in the list's column (`AppShell`'s main), as the floating + is, never over a task's pane */
}

.count {
  padding-top: var(--row-pad);
  font-size: var(--text-count);
  color: var(--mute);
  white-space: nowrap;
}

.actions {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  justify-content: space-between;
  column-gap: var(--row-pad);
  font-size: var(--text-ui);
}

.action {
  min-width: var(--press-min);
  text-align: center;
  white-space: nowrap;
}

.action.danger {
  color: var(--red);
}

.action:disabled,
.action.danger:disabled {
  color: var(--mute);
  cursor: default;
}
</style>
