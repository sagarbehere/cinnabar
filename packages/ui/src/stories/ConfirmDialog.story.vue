<script setup lang="ts">
import ConfirmDialog, { type ConfirmChoice } from '../components/ConfirmDialog.vue';

// [TREE-11] The dialog is a modal, so each theme is its own variant.
const one: ConfirmChoice[] = [
  { value: 'only-this', label: 'Only this one', key: 'O' },
  { value: 'all', label: 'Complete all', default: true },
];
const several: ConfirmChoice[] = [
  { value: 'only-this', label: 'Only these', key: 'O' },
  { value: 'all', label: 'Complete all', default: true },
];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="ConfirmDialog" group="pickers">
    <Variant title="one task · light" :setup-app="() => setTheme('light')"><ConfirmDialog title="Complete subtasks?" message="Complete “Plan trip” and its 4 open subtasks?" :choices="one" /></Variant>
    <Variant title="one task · dark" :setup-app="() => setTheme('dark')"><ConfirmDialog title="Complete subtasks?" message="Complete “Plan trip” and its 4 open subtasks?" :choices="one" /></Variant>
    <Variant title="several · light" :setup-app="() => setTheme('light')"><ConfirmDialog title="Complete subtasks?" message="Complete 3 tasks and their 7 open subtasks?" :choices="several" /></Variant>
  </Story>
</template>
