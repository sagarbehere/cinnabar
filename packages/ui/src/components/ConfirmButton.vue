<script setup lang="ts" generic="K extends CommandId">
// [UI-58] [UI-65] [PROP-11] The two-step button (R-26, ADR 104): the first click arms it ("Delete…"
// becomes "Delete Today"), the second runs its command through the app's runner, like
// `CommandButton`, so its look and its click come from one id. A command that deletes looks so
// (`danger`). Its shape is the shared `.button` (R-157); its own classes carry its prefix: a parent's scoped rule
// reaches a child's root, and PropertySettings' box is `.danger`. It stays one element, so the focus stays on it when it arms (Enter, Enter).
import type { CommandArgs, CommandId } from '@cinnabar/core';
import { ref, watch } from 'vue';
import { useCommand } from '../logic/key-hints';

const props = defineProps<{
  command: K;
  /** What it says before the first click ("Delete…"). */
  label: string;
  /** What it says once armed ("Delete Today"); the second click runs the command. */
  armedLabel: string;
  /** What it acts on (an id, a tag): choosing another disarms it. */
  subject: string;
  args?: CommandArgs[K];
  /** The view it acts on, as if that view were open (Settings → Views). */
  view?: string | undefined;
}>();

const { run, dangerOf } = useCommand();
const armed = ref(false);
watch(
  () => props.subject,
  () => (armed.value = false),
);

function click() {
  if (!armed.value) {
    armed.value = true;
    return;
  }
  armed.value = false;
  run(props.command, {
    ...(props.args === undefined ? {} : { args: props.args }),
    ...(props.view === undefined ? {} : { view: props.view }),
  });
}
</script>

<template>
  <button
    type="button"
    class="button"
    :class="[dangerOf(command) ? 'confirm-danger' : 'confirm-plain', { 'confirm-armed': armed }]"
    @click="click"
  >
    {{ armed ? armedLabel : label }}
  </button>
</template>

<style scoped>
.confirm-plain.confirm-armed {
  font-weight: var(--weight-strong);
}

.confirm-danger {
  border-color: var(--red);
  background: none;
  color: var(--red);
  font-weight: var(--weight-strong);
}

.confirm-danger.confirm-armed {
  background: var(--red);
  color: var(--pane);
}
</style>
