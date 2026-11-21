<script setup lang="ts" generic="On extends CommandId, Off extends CommandId">
// ADR 164: a switch that runs a command, `on` when turned on and `off` when turned off, through the app's runner
// as `CommandButton` does (the pin switch: `view.pin`/`view.unpin`; sync on this device: `sync.resume`/`sync.pause`).
// A value a form keeps until it is saved uses `Switch` itself (the view editor's draft).
import type { CommandId } from '@cinnabar/core';
import { useCommand } from '../logic/key-hints';
import Switch from './Switch.vue';

const props = defineProps<{
  checked: boolean;
  label: string;
  on: On;
  off: Off;
  /** The view it acts on, as if that view were open (Settings → Views). */
  view?: string | undefined;
}>();

const { run } = useCommand();
const change = (checked: boolean) =>
  run(checked ? props.on : props.off, props.view === undefined ? {} : { view: props.view });
</script>

<template>
  <Switch :checked="checked" :label="label" @change="change" />
</template>
