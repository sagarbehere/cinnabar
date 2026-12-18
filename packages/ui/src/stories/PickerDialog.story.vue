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
// [UI-102] The repeat picker: a phrase typed, the line saying what it would do; text that isn't a repeat, muted.
const repeatRow = (q: string): PickerItem[] =>
  q.trim() ? [{ pick: { kind: 'repeat', phrase: q }, label: 'Every 2 weeks on Tue' }] : [];
const repeatSaid = () => ({
  lines: ['Every 2 weeks on Tue · Tue 29 Sep, Tue 13 Oct, Tue 27 Oct', 'Do date → Tue 29 Sep'],
  muted: false,
});
const notRepeat = () => ({ lines: ['Not a repeat: try “every mon” or Custom…'], muted: true });
// Each variant sets the theme, and the keyboard's room only where it draws the keyboard up, so no variant keeps another's.
const setTheme = (theme: string, keyboard = '0px') => {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.setProperty('--keyboard-inset', keyboard);
};
// [UI-121] The phone's date picker while typing, the keyboard up (an iPhone's, 336px): the list and the time box, the
// calendar set aside, the calendar icon at the field's end (render 4 of ADR 261). The date typed: Fri 2 Oct.
const typedDate = (q: string): PickerItem[] =>
  q.trim() ? [{ pick: { kind: 'date', date: '2026-10-02' }, label: 'Fri 2 Oct', hint: q }] : [];
</script>

<template>
  <Story title="PickerDialog" group="pickers">
    <Variant title="date · light" :setup-app="() => setTheme('light')"
      ><PickerDialog
        title="Do date"
        placeholder="tmrw, next fri, oct 5…"
        :items="items"
        :calendar="calendar"
        :time-box="{ opened: '09:30' }"
    /></Variant>
    <Variant title="date · dark" :setup-app="() => setTheme('dark')"
      ><PickerDialog
        title="Do date"
        placeholder="tmrw, next fri, oct 5…"
        :items="items"
        :calendar="calendar"
        :time-box="{ opened: '09:30' }"
    /></Variant>
    <Variant title="tags (multi) · light" :setup-app="() => setTheme('light')"
      ><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi
    /></Variant>
    <Variant title="tags (multi) · dark" :setup-app="() => setTheme('dark')"
      ><PickerDialog title="Tags" placeholder="Add or remove tags" :items="tags" multi
    /></Variant>
    <Variant title="repeat · typed · light" :setup-app="() => setTheme('light')"
      ><PickerDialog
        title="Repeat “Water plants”"
        placeholder="every mon…"
        :items="[]"
        :search="repeatRow"
        :preview="repeatSaid"
        initial-query="every 2 weeks on tue"
    /></Variant>
    <Variant title="repeat · typed · dark" :setup-app="() => setTheme('dark')"
      ><PickerDialog
        title="Repeat “Water plants”"
        placeholder="every mon…"
        :items="[]"
        :search="repeatRow"
        :preview="repeatSaid"
        initial-query="every 2 weeks on tue"
    /></Variant>
    <Variant title="repeat · not a repeat · light" :setup-app="() => setTheme('light')"
      ><PickerDialog
        title="Repeat “Water plants”"
        placeholder="every mon…"
        :items="[]"
        :search="() => []"
        :preview="notRepeat"
        initial-query="whenever"
    /></Variant>
    <Variant title="the phone · date · keyboard up · light" :setup-app="() => setTheme('light', '336px')"
      ><PickerDialog
        title="Do date"
        placeholder="tmrw, next fri, oct 5…"
        :items="items"
        :extra="typedDate"
        :calendar="calendar"
        :time-box="{ opened: '09:30' }"
        initial-query="fri"
        phone
        finger
        keyboard-up
    /></Variant>
    <Variant title="the phone · date · keyboard up · dark" :setup-app="() => setTheme('dark', '336px')"
      ><PickerDialog
        title="Do date"
        placeholder="tmrw, next fri, oct 5…"
        :items="items"
        :extra="typedDate"
        :calendar="calendar"
        :time-box="{ opened: '09:30' }"
        initial-query="fri"
        phone
        finger
        keyboard-up
    /></Variant>
  </Story>
</template>
