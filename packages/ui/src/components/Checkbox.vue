<script setup lang="ts">
// A circle checkbox; a reminder's a bell ([UI-123], ADR 260: render B). It isn't a tab stop: the list completes tasks with
// X / Mod+. (commands).
// It runs `task.toggleComplete` ([UI-61], ADR 101): on its row in the list, else on the selection.
// [UI-85] In the selection mode it is only drawn: no command, nothing for a screen reader to press; a tap on it is
// the row's, which selects (R-292). [CMD-61] A held row's runs `task.undoCompletion`, in the selection mode too.
import { checkboxLabel, completeVerb, undoCompletionTitle } from '@cinnabar/core';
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
  <span
    v-if="inert && !held"
    class="checkbox"
    :class="{ done: status === 'done', reminder: kind === 'reminder' }"
    aria-hidden="true"
  >
    <Icon v-if="kind === 'reminder'" name="bell" size="m" />
    <Icon v-else-if="status === 'done'" name="tick" size="xs" :stroke="3.5" />
  </span>
  <CommandButton
    v-else
    :command="held ? 'task.undoCompletion' : 'task.toggleComplete'"
    :label="held ? undoCompletionTitle(kind) : completeVerb(status === 'done', kind)"
    :row="row"
    :guard="guard"
    role="checkbox"
    tabindex="-1"
    class="checkbox"
    :class="{ done: status === 'done', reminder: kind === 'reminder' }"
    :aria-checked="status === 'done'"
    :aria-label="checkboxLabel(kind, title)"
    @click.stop
  >
    <Icon v-if="kind === 'reminder'" name="bell" size="m" />
    <Icon v-else-if="status === 'done'" name="tick" size="xs" :stroke="3.5" />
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

.checkbox.done:not(.reminder) {
  background: var(--acc);
  border-color: var(--acc);
}

/* [UI-123] A reminder: a bell where the circle is, the same box and press area, in the open circle's colour. */
.checkbox.reminder {
  border: none;
  border-radius: 0;
  color: var(--mute);
}

/* [UI-123] Dismissed: the same bell at 40%. An exception (docs/architecture.md §7; ADR 260 decision 16) to the 3:1 a
   control keeps ([UI-43]): about 1.5:1, the owner's choice after three renders; the state is also the title's muted colour and the control's
   `aria-checked`, the bell keeps its whole press area, and *Undismiss* is also X, the menus and the palette. */
.checkbox.reminder.done {
  opacity: 0.4;
}
</style>
