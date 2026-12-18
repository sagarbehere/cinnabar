<script setup lang="ts">
// A keyboard-first picker ([CMD-13]): the shared combobox in a modal dialog. Esc closes it. The date,
// tag, move and property pickers and the command palette use it.
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import {
  PICKER_KEYS,
  TIME_BOX_PROBLEM,
  timeBoxEdit,
  timeBoxPick,
  timeBoxZone,
  waitsForBox,
  withTimeBox,
  type TimeBoxEdit,
} from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { focusSheetInstead } from '../logic/open-focus';
import { pickerList, pickerSheet, type PickerItem, type PickValue } from '../logic/picker';
import { useToastHost } from '../logic/toast-host';
import { computed, ref, watch } from 'vue';
import Combobox from './Combobox.vue';
import DatePicker from './DatePicker.vue';
import Icon from './Icon.vue';
import TimeBox from './TimeBox.vue';

const props = withDefaults(
  defineProps<{
    title: string;
    placeholder: string;
    items: readonly PickerItem[];
    /** Items computed from the query (e.g. a parsed date), shown first. */
    extra?: (query: string) => PickerItem[];
    /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]: the tag picker ranks its own). */
    search?: ((query: string) => PickerItem[]) | undefined;
    /** Keep the picker open after a pick (multi-select). */
    multi?: boolean;
    /** [UI-88] The phone's arrangement: a picker kept open hosts the toasts there; on the desktop they draw below it ([UI-72]). */
    phone?: boolean;
    /** [UI-121] The main pointer is a finger: with `phone`, a date picker opens with its sheet focused, not its field. */
    finger?: boolean;
    /** [UI-121] The on-screen keyboard is up (`keyboard.ts`'s measure): a phone's date picker sets its calendar aside. */
    keyboardUp?: boolean;
    /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
    limit?: number;
    /** Text the input starts with (e.g. the current filter). */
    initialQuery?: string;
    /** [UI-47] A date picker: show a month calendar under the list. Item values are `YYYY-MM-DD`. */
    calendar?: { value: string | null; today: string; weekStart: number } | undefined;
    /** [CMD-57] A date's picker (a built-in date's or a date property's): a time box under the calendar, opening with this text (the task's own time, in the time format). */
    timeBox?: { opened: string; zone?: string } | undefined;
    /** [UI-88] D87: its lists are still loading (it is drawn first): a return waits for them. */
    loading?: boolean;
    /** [UI-102] A line under the field saying what the text typed would do, in the accent tint; muted when it can't be picked. */
    preview?: ((query: string) => { lines: readonly string[]; muted: boolean } | null) | undefined;
  }>(),
  {
    extra: () => [],
    search: undefined,
    multi: false,
    phone: false,
    finger: false,
    keyboardUp: false,
    limit: 50,
    initialQuery: '',
    calendar: undefined,
    timeBox: undefined,
    loading: false,
    preview: undefined,
  },
);
const emit = defineEmits<{ pick: [value: PickValue]; close: [] }>();

const query = ref(props.initialQuery);
/** [UI-121] ADR 261: what the sheet focuses as it opens and shows, by the arrangement, the pointer and the keyboard. */
const sheet = computed(() =>
  pickerSheet({ phone: props.phone, finger: props.finger, keyboardUp: props.keyboardUp, date: !!props.calendar }),
);
const content = ref<{ $el: HTMLElement }>();
/** [UI-121] With its field not focused as it opens, the sheet itself takes the focus (a screen reader starts in it). */
function openFocus(e: Event) {
  if (!sheet.value.fieldFocusedOnOpen) focusSheetInstead(e, content.value?.$el);
}
/** [UI-121] The calendar icon: the field (or the time box) gives the focus to the sheet, which closes the keyboard. */
const showCalendar = () => content.value?.$el.focus();
// [UI-121] decision 6: Esc closes it while the sheet itself has the focus, as it does from the field (Combobox's keys);
// reka's own Esc is the topmost layer's, the combobox's list, which leaves it to the field.
useFieldKeys(
  'picker',
  () => content.value?.$el,
  bindKeys(PICKER_KEYS, {
    close: () => (document.activeElement === content.value?.$el ? () => void (open.value = false) : undefined),
    pick: () => undefined, // Enter picks from the field only: the sheet has no choice highlighted to take
  }),
);
const open = ref(true);
watch(open, (o) => {
  if (!o) emit('close');
});
// The date typed in the box, if it parses: the calendar shows it.
const dateOf = (i: PickerItem) => ('pick' in i && i.pick.kind === 'date' ? i.pick.date : null);
const suggested = computed(() =>
  query.value.trim()
    ? (props
        .extra(query.value)
        .map(dateOf)
        .find((d) => d !== null) ?? null)
    : null,
);

function onPick(value: PickValue) {
  // [CMD-57] A date picked while the time box doesn't read waits, so what was typed there isn't dropped unsaid.
  if (props.timeBox && waitsForBox(value, boxEdit.value)) return holdForBox();
  emit('pick', withTimeBox(value, boxEdit.value));
  if (!props.multi) open.value = false;
}

// [CMD-57] The time box: its text, what it reads against its opening, and whether a pick has waited on it.
const boxText = ref(props.timeBox?.opened ?? '');
const boxTried = ref(false);
watch(boxText, () => (boxTried.value = false));
const boxEdit = computed((): TimeBoxEdit =>
  props.timeBox && props.calendar
    ? timeBoxEdit(boxText.value, props.timeBox.opened, props.calendar.today, props.calendar.weekStart)
    : { reads: true },
);
const boxProblem = computed(() => (boxTried.value && !boxEdit.value.reads ? TIME_BOX_PROBLEM : null));
const boxField = ref<{ focus: () => void }>();
function holdForBox() {
  boxTried.value = true;
  // [UI-121] decision 8: a phone's date picker under a finger shows the problem in place, the keyboard down, the calendar kept
  if (sheet.value.boxFocusedOnHold) boxField.value?.focus();
}
/** Enter in the box, or *No time*: the date typed in the line with the box's time, or the time alone; nothing changed, it closes. */
function setFromBox(edit: TimeBoxEdit) {
  if (!edit.reads) return holdForBox();
  // What Enter in the line would pick, once something is typed there (never the list's Today, which tops an empty line).
  const top = query.value.trim()
    ? pickerList(props.items, query.value, { extra: props.extra, search: props.search, limit: props.limit })[0]
    : undefined;
  const pick = timeBoxPick(top && 'pick' in top ? top.pick : null, edit);
  if (pick) emit('pick', pick);
  open.value = false;
}
function noTime() {
  boxText.value = '';
  setFromBox({ reads: true, time: null });
}
const shownPreview = computed(() => props.preview?.(query.value) ?? null);
const combobox = ref<{ pick: (value: PickValue) => void }>();
/** [UI-88] D76: on the phone a picker that stays open after a pick hosts the toasts its picks make. */
const toasts = ref<HTMLElement>();
useToastHost(
  () => toasts.value,
  () => props.multi && props.phone,
);
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        ref="content"
        class="pk-dialog modal-dialog"
        tabindex="-1"
        :aria-describedby="undefined"
        @open-auto-focus="openFocus"
      >
        <DialogTitle class="visually-hidden">{{ title }}</DialogTitle
        ><DialogDescription class="visually-hidden">{{ placeholder }}</DialogDescription>
        <Combobox
          ref="combobox"
          v-model:query="query"
          :label="title"
          :placeholder="placeholder"
          :loading="loading"
          :items="items"
          :extra="extra"
          :search="search"
          :multi="multi"
          :limit="limit"
          :focus-on-open="sheet.fieldFocusedOnOpen"
          @pick="onPick"
          @escape="open = false"
        >
          <template #before><div ref="toasts" class="pk-toasts" /></template>
          <template v-if="sheet.calendarKey" #field-end>
            <button
              type="button"
              class="pk-calendar-key bare-button press-box"
              aria-label="Calendar"
              @click="showCalendar"
            >
              <Icon name="calendar" size="m" class="tone-acc" />
            </button>
          </template>
          <template #after-field>
            <div
              v-if="shownPreview"
              class="pk-preview"
              :class="{ muted: shownPreview.muted }"
              role="status"
              aria-label="What it reads as"
            >
              <div v-for="line in shownPreview.lines" :key="line">{{ line }}</div>
            </div>
          </template>
          <!-- [UI-121] set aside, not unmounted, while a phone's keyboard is up: the month shown is kept -->
          <DatePicker
            v-if="calendar"
            v-show="sheet.calendarShown"
            :value="calendar.value"
            :today="calendar.today"
            :week-start="calendar.weekStart"
            :suggested="suggested"
            @pick="(v: string) => combobox?.pick({ kind: 'date', date: v })"
          />
          <TimeBox
            v-if="calendar && timeBox"
            ref="boxField"
            v-model="boxText"
            :problem="boxProblem"
            :zone="timeBoxZone(boxEdit, timeBox.zone)"
            @set="setFromBox(boxEdit)"
            @no-time="noTime"
          />
        </Combobox>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* Not scoped: the dialog is teleported to <body>, outside this component. Classes are prefixed pk-. */

.pk-toasts:has(.toast) {
  padding: var(--space-2) var(--space-2) 0;
}

.pk-preview {
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--line);
  background: var(--acc-soft);
  color: var(--acc);
  font-size: var(--text-note);
}

.pk-preview.muted {
  background: none;
  color: var(--mute);
}

.pk-dialog {
  --dialog-top: 14vh;
  --dialog-w: var(--picker-w);
  --dialog-pad: 0px; /* a length: the sheet adds the insets to it */

  display: flex; /* [UI-88] its combobox shrinks to the sheet's room (Combobox.vue) */
  flex-direction: column;
  overflow: hidden;
}
</style>
