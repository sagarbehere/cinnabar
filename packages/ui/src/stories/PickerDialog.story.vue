<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import PickerDialog from '../components/PickerDialog.vue';

// The picker is a modal, so each theme is its own variant.
const items = [
  { value: FIXTURE_TODAY, label: 'Today', hint: 'Sun 27 Sep' },
  { value: '2026-09-28', label: 'Tomorrow' },
  { value: '2026-10-05', label: 'Next week' },
  { value: 'clear', label: 'Clear' },
];
// [UI-47] The calendar: the task's current date is Wed 30 Sep; today is Sun 27 Sep.
const calendar = { value: '2026-09-30', today: FIXTURE_TODAY, weekStart: 1 };
const tags = [
  { value: 'sync', label: '#sync', checked: true },
  { value: 'spike', label: '#spike', checked: true },
  { value: 'vps', label: '#vps' },
];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="PickerDialog" group="pickers">
    <Variant title="date · light" :setup-app="() => setTheme('light')"><PickerDialog title="Do date" placeholder="tmrw, next fri, oct 5…" :items="items" :calendar="calendar" /></Variant>
    <Variant title="date · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="Do date" placeholder="tmrw, next fri, oct 5…" :items="items" :calendar="calendar" /></Variant>
    <Variant title="tags (multi) · light" :setup-app="() => setTheme('light')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
    <Variant title="tags (multi) · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
  </Story>
</template>
