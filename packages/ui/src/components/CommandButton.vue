<script setup lang="ts" generic="K extends CommandId">
// [UI-61] The one way a control pairs a tooltip with a command (ADR 101): its tooltip is the label
// and the command's key from the registry, and its click runs that same command through the app's
// runner, so the two can't name different commands. A command that deletes looks so (`danger`, ADR 104).
import type { CommandArgs, CommandId } from '@cinnabar/core';
import { computed } from 'vue';
import { useCommand, withKey } from '../logic/key-hints';

const props = defineProps<{
  command: K;
  /** The tooltip's name, before the key. */
  label: string;
  /** ADR 138: typed by `command`; optional even when it needs them, and with a union of commands checked against them all (a prop can't be either by command; `controlRunner`). */
  args?: CommandArgs[K];
  /** The row it belongs to: the command runs on that row, and the click doesn't reach the row. */
  row?: string | undefined;
  /** [CMD-33] The list checkbox's guard (the app ignores a same-spot click right after a row left). */
  guard?: boolean | undefined;
  /** When the command's key doesn't do what this click does (its key runs it without `args`). */
  hideKey?: boolean | undefined;
}>();

const { keyOf, run, dangerOf } = useCommand();
const shownKey = computed(() => (props.hideKey ? undefined : keyOf(props.command)));
const title = computed(() => withKey(props.label, shownKey.value));

/** [CMD-33] Where the pointer went down on it: the guard compares that (a click from a script has no position). */
let downAt = { x: -1, y: -1 };

function click(e: MouseEvent) {
  if (props.row !== undefined) e.stopPropagation();
  run(props.command, {
    ...(props.args === undefined ? {} : { args: props.args }),
    ...(props.row === undefined ? {} : { row: props.row }),
    ...(props.guard ? { guardAt: downAt } : {}),
  });
}
</script>

<template>
  <button type="button" :title="title" :class="{ 'command-danger': dangerOf(command) }" @pointerdown="(e) => (downAt = { x: e.clientX, y: e.clientY })" @click="click"><slot :keys="shownKey" /></button>
</template>

<style scoped>
/* A command that destroys something looks so (`danger`, ADR 104), drawn here and never by a parent
   (ADR 132): `button.` so it outranks a parent's scoped rule for its own buttons' colour. */
button.command-danger {
  color: var(--red);
}
</style>
