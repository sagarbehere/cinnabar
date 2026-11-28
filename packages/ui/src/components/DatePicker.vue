<script setup lang="ts">
// [UI-47] The month calendar in the date pickers, built on Reka UI's Calendar (ADR 022). Dates are
// `YYYY-MM-DD` text outside this component. Tab from the picker's text box lands on the typed
// date, the current date or today. Reka handles the arrows and Enter/Space; PageUp/PageDown (a
// month) and Home/End (the week's first and last day) are added here.
import { endOfWeek, isIsoDate, startOfWeek } from '@cinnabar/filter';
import { type DateValue, parseDate } from '@internationalized/date';
import {
  CalendarCell,
  CalendarCellTrigger,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHead,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarHeader,
  CalendarHeading,
  CalendarNext,
  CalendarPrev,
  CalendarRoot,
} from 'reka-ui';
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue';
import { CALENDAR_KEYS } from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { DATE_LOCALE } from '../logic/format';
import Icon from './Icon.vue';

const props = defineProps<{
  /** The task's current date, if any. */
  value: string | null;
  today: string;
  /** 1 = Monday … 7 = Sunday ([DATA-27]). */
  weekStart: number;
  /** A date typed in the text box ([CMD-14]): its month is shown and the day marked. */
  suggested?: string | null;
  /** The key layer of what it is drawn in: a picker's, or a dialog's (the repeat builder's *Ends on*, [UI-102]), so its keys answer before its host's. */
  layer?: 'picker' | 'dialog';
}>();
const emit = defineEmits<{ pick: [date: string] }>();

/** A date the calendar can show, when `iso` is one (filter's `isIsoDate`; never a caught exception, R-88). */
const toDate = (iso: string | null | undefined): DateValue | undefined =>
  iso && isIsoDate(iso) ? parseDate(iso) : undefined;

const model = computed(() => toDate(props.value) ?? null);
const placeholder = shallowRef<DateValue>(toDate(props.suggested) ?? model.value ?? (toDate(props.today) as DateValue));
watch(
  () => props.suggested,
  (s) => {
    const d = toDate(s) ?? model.value ?? toDate(props.today);
    if (d) placeholder.value = d;
  },
);

const weekStartsOn = computed(() => (props.weekStart % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6);
const onPick = (d: DateValue | DateValue[] | undefined) => {
  if (d && !Array.isArray(d)) emit('pick', d.toString());
};

const root = useTemplateRef<{ $el: HTMLElement }>('root');
/** Moves the calendar to the day `to` gives from the focused one, and focuses it; nothing when no day has the focus. */
function moveFrom(to: (from: DateValue) => DateValue) {
  const from = toDate(document.activeElement?.closest('[data-value]')?.getAttribute('data-value'));
  if (!from) return undefined;
  return () => {
    const day = to(from);
    placeholder.value = day;
    return nextTick(() =>
      root.value?.$el.querySelector<HTMLElement>(`[data-value="${day.toString()}"]:not([data-outside-view])`)?.focus(),
    ); // a key's handler: its dispatcher reports a failure (R-121)
  };
}
// The calendar's own keys (ADR 102, `CALENDAR_KEYS`), on the focused day: in its picker's layer, inside it.
useFieldKeys(
  props.layer ?? 'picker',
  () => root.value?.$el,
  bindKeys(CALENDAR_KEYS, {
    previousMonth: () => moveFrom((d) => d.subtract({ months: 1 })),
    nextMonth: () => moveFrom((d) => d.add({ months: 1 })),
    weekStart: () => moveFrom((d) => parseDate(startOfWeek(d.toString(), props.weekStart))),
    weekEnd: () => moveFrom((d) => parseDate(endOfWeek(d.toString(), props.weekStart))),
  }),
);
</script>

<template>
  <CalendarRoot
    v-slot="{ weekDays, grid }"
    ref="root"
    v-model:placeholder="placeholder"
    class="dp"
    :model-value="model"
    :week-starts-on="weekStartsOn"
    :locale="DATE_LOCALE"
    weekday-format="short"
    fixed-weeks
    prevent-deselect
    calendar-label="Calendar"
    @update:model-value="onPick"
  >
    <CalendarHeader class="dp-header">
      <CalendarPrev class="dp-nav bare-button" aria-label="Previous month" tabindex="-1"
        ><Icon name="chevron-left" size="s"
      /></CalendarPrev>
      <CalendarHeading class="dp-heading" />
      <CalendarNext class="dp-nav bare-button" aria-label="Next month" tabindex="-1"
        ><Icon name="chevron-right" size="s"
      /></CalendarNext>
    </CalendarHeader>
    <CalendarGrid v-for="month in grid" :key="month.value.toString()" class="dp-grid">
      <CalendarGridHead>
        <CalendarGridRow>
          <CalendarHeadCell v-for="day in weekDays" :key="day" class="dp-weekday">{{ day }}</CalendarHeadCell>
        </CalendarGridRow>
      </CalendarGridHead>
      <CalendarGridBody>
        <CalendarGridRow v-for="(week, i) in month.rows" :key="i">
          <CalendarCell v-for="day in week" :key="day.toString()" :date="day" class="dp-cell">
            <CalendarCellTrigger
              :day="day"
              :month="month.value"
              class="dp-day"
              :class="{ today: day.toString() === today, suggested: day.toString() === suggested }"
            />
          </CalendarCell>
        </CalendarGridRow>
      </CalendarGridBody>
    </CalendarGrid>
  </CalendarRoot>
</template>

<style>
/* Not scoped: it renders inside the teleported picker dialog. Classes are prefixed dp-. */
.dp {
  padding: var(--space-2) var(--space-3) var(--space-3);
  border-top: 1px solid var(--line);
}

.dp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-half) var(--space-1);
}

.dp-heading {
  font-size: var(--text-control-small);
  font-weight: var(--weight-strong);
}

.dp-nav {
  align-items: center;
  justify-content: center;
  width: var(--calendar-nav);
  height: var(--calendar-nav);
  border-radius: var(--radius-control);
}

.dp-nav:hover {
  background: var(--row-sel);
  color: var(--ink);
}

.dp-grid {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed; /* seven equal columns, whatever a weekday's name: a day a finger's width under one ([UI-32]) */
}

.dp-weekday {
  padding: var(--space-half) 0 var(--space-1);
  font-size: var(--text-label);
  font-weight: var(--weight-strong);
  color: var(--mute);
}

.dp-cell {
  padding: 1px;
  text-align: center;
}

.dp-day {
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--calendar-day-h);
  border-radius: var(--radius-control);
  font-size: var(--text-control-small);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  outline: none;
}

.dp-day:hover {
  background: var(--row-sel);
}

.dp-day[data-outside-view] {
  color: var(--mute);
  opacity: 0.55;
}

.dp-day.today {
  color: var(--acc);
  font-weight: var(--weight-strong);
}

.dp-day.suggested {
  box-shadow: var(--ring-suggested);
}

.dp-day[data-selected] {
  background: var(--acc);
  color: var(--pane);
}

.dp-day:focus-visible,
.dp-day[data-focused] {
  box-shadow: var(--ring-focus);
}
</style>
