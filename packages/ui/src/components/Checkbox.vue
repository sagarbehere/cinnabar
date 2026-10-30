<script setup lang="ts">
// A circle checkbox. It isn't a tab stop: the list completes tasks with X / Mod+. (commands).
// It runs `task.toggleComplete` ([UI-61], ADR 101): on its row in the list, else on the selection.
import type { Status } from '@cinnabar/filter';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{
  status: Status;
  label: string;
  /** The list row it completes; the detail pane's acts on the selection. */
  row?: string | undefined;
  /** [CMD-33] The list's guard against a row that slid under the pointer. */
  guard?: boolean | undefined;
}>();
</script>

<template>
  <CommandButton
    command="task.toggleComplete"
    :label="status === 'done' ? 'Reopen' : 'Complete'"
    :row="row"
    :guard="guard"
    role="checkbox"
    tabindex="-1"
    class="checkbox"
    :class="{ done: status === 'done' }"
    :aria-checked="status === 'done'"
    :aria-label="label"
    @click.stop
  >
    <Icon v-if="status === 'done'" name="tick" :size="11" :stroke="3.5" />
  </CommandButton>
</template>

<style scoped>
.checkbox {
  width: var(--check-size);
  height: var(--check-size);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1.5px solid var(--mute);
  border-radius: 50%;
  background: none;
  color: var(--pane);
  cursor: pointer;
}

.checkbox.done {
  background: var(--acc);
  border-color: var(--acc);
}
</style>
