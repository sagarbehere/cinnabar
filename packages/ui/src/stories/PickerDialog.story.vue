<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import PickerDialog from '../components/PickerDialog.vue';
import type { PickerItem } from '../logic/picker';

// The picker is a modal, so each theme is its own variant.
const items: PickerItem[] = [
  { pick: { kind: 'date', date: FIXTURE_TODAY }, label: 'Today', hint: 'Sun 27 Sep' },
  { pick: { kind: 'date', date: '2026-09-28' }, label: 'Tomorrow' },
  { pick: { kind: 'date', date: '2026-10-05' }, label: 'Next week' },
  { pick: { kind: 'clear' }, label: 'Clear' },
];
// [UI-47] The calendar: the task's current date is Wed 30 Sep; today is Sun 27 Sep. [CMD-57] Its time box: the task's own time.
const calendar = { value: '2026-09-30', today: FIXTURE_TODAY, weekStart: 1 };
const tags: PickerItem[] = [
  { pick: { kind: 'tag', tag: 'sync' }, label: '#sync', checked: true },
  { pick: { kind: 'tag', tag: 'spike' }, label: '#spike', checked: true },
  { pick: { kind: 'tag', tag: 'vps' }, label: '#vps' },
];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="PickerDialog" group="pickers">
    <Variant title="date · light" :setup-app="() => setTheme('light')"><PickerDialog title="Do date" placeholder="tmrw, next fri, oct 5…" :items="items" :calendar="calendar" :time-box="{ opened: '09:30' }" /></Variant>
    <Variant title="date · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="Do date" placeholder="tmrw, next fri, oct 5…" :items="items" :calendar="calendar" :time-box="{ opened: '09:30' }" /></Variant>
    <Variant title="tags (multi) · light" :setup-app="() => setTheme('light')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
    <Variant title="tags (multi) · dark" :setup-app="() => setTheme('dark')"><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi /></Variant>
  </Story>
</template>
