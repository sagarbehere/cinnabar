<script setup lang="ts">
// A circle checkbox. It isn't a tab stop: the list completes tasks with X / Mod+. (commands).
// It runs `task.toggleComplete` ([UI-61], ADR 101): on its row in the list, else on the selection.
// [UI-85] In the selection mode it is only drawn: no command, nothing for a screen reader to press; a tap on it is
// the row's, which selects (R-292). [CMD-61] A held row's runs `task.undoCompletion`, in the selection mode too.
import { checkboxLabel, completeVerb } from '@cinnabar/core';
import type { Status, TaskKind } from '@cinnabar/filter';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{
  status: Status;
  /** [UI-122] A reminder's control dismisses: its words say so. */
  kind: TaskKind;
  /** Its task's title, which a screen reader hears with the verb (`checkboxLabel`). */
  title: string | undefined;
  /** The list row it completes; the detail pane's acts on the selection. */
  row?: string | undefined;
  /** [CMD-33] The list's guard against a row that slid under the pointer. */
  guard?: boolean | undefined;
  /** [UI-85] The selection mode: drawn, not pressed. */
  inert?: boolean | undefined;
  /** [CMD-61] Its row is held after a repeating task's completion: it takes back that step. */
  held?: boolean | undefined;
}>();
</script>

<template>
  <span v-if="inert && !held" class="checkbox" :class="{ done: status === 'done' }" aria-hidden="true">
    <Icon v-if="status === 'done'" name="tick" size="xs" :stroke="3.5" />
  </span>
  <CommandButton
    v-else
    :command="held ? 'task.undoCompletion' : 'task.toggleComplete'"
    :label="held ? undefined : completeVerb(status === 'done', kind)"
    :row="row"
    :guard="guard"
    role="checkbox"
    tabindex="-1"
    class="checkbox"
    :class="{ done: status === 'done' }"
    :aria-checked="status === 'done'"
    :aria-label="checkboxLabel(kind, title)"
    @click.stop
  >
    <Icon v-if="status === 'done'" name="tick" size="xs" :stroke="3.5" />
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

span.checkbox {
  cursor: inherit;
}

.checkbox.done {
  background: var(--acc);
  border-color: var(--acc);
}
</style>
