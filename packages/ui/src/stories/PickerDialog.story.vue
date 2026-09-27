<script setup lang="ts">
import PickerDialog from '../components/PickerDialog.vue';

// The picker is a modal, so each theme is its own variant.
const items = [
  { value: 'today', label: 'Today', hint: 'Sun 27 Sep' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'next', label: 'Next week' },
  { value: 'clear', label: 'Clear' },
];
const tags = [
  { value: 'sync', label: '#sync', checked: true },
  { value: 'spike', label: '#spike', checked: true },
  { value: 'vps', label: '#vps' },
];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="PickerDialog" group="pickers">
    <Variant title="date · light" :setup-app="() => setTheme('light')"><PickerDialog title="When" placeholder="tmrw, next fri, oct 5…" :items="items" /></Variant>
    <Variant title="date · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="When" placeholder="tmrw, next fri, oct 5…" :items="items" /></Variant>
    <Variant title="tags (multi) · light" :setup-app="() => setTheme('light')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
    <Variant title="tags (multi) · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
  </Story>
</template>
