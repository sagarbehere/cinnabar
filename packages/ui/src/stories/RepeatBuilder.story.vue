<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { RepeatControls } from '@cinnabar/core';
import RepeatBuilder from '../components/RepeatBuilder.vue';

// [UI-102] The repeat builder (ADR 204 Q2's labelled form): weekly, and monthly on the 31st with its warning.
const base: RepeatControls = {
  interval: 2,
  freq: 'weekly',
  weekDays: ['MO', 'TH'],
  monthBy: 'days',
  monthDays: [31],
  workDays: null,
  nth: 2,
  weekday: 'TU',
  yearBy: 'date',
  month: 9,
  day: 27,
  from: 'schedule',
  anchor: null,
  end: 'never',
  count: 10,
  until: '2027-09-27',
};
const anchors = [
  { anchor: null, label: 'do date', on: true },
  { anchor: 'due', label: 'due date', on: false },
] as const;
const weekly = {
  reads: true,
  lines: ['Every 2 weeks on Mon and Thu · Mon 28 Sep, Thu 1 Oct, Mon 12 Oct', 'Do date moves to Mon 28 Sep'],
};
const monthly = {
  reads: true,
  lines: ['Every month on the 31st 12 times · Wed 30 Sep, Sat 31 Oct, Thu 31 Dec', 'Do date moves to Wed 30 Sep'],
};
const warning = [
  { text: 'Months without a 31st are skipped.', fix: { label: 'Use the last day instead', controls: base } },
];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="RepeatBuilder" group="pickers">
    <Variant title="weekly · light" :setup-app="() => setTheme('light')">
      <RepeatBuilder
        title="Custom repeat for “Water plants”"
        :controls="base"
        text="every 2 weeks on Mon and Thu"
        :anchors="anchors"
        :week-start="1"
        :today="FIXTURE_TODAY"
        :problem="null"
        :preview="weekly"
        :warnings="[]"
        ready
        :finger="false"
      />
    </Variant>
    <Variant title="weekly · dark" :setup-app="() => setTheme('dark')">
      <RepeatBuilder
        title="Custom repeat for “Water plants”"
        :controls="base"
        text="every 2 weeks on Mon and Thu"
        :anchors="anchors"
        :week-start="1"
        :today="FIXTURE_TODAY"
        :problem="null"
        :preview="weekly"
        :warnings="[]"
        ready
        :finger="false"
      />
    </Variant>
    <Variant title="monthly, the 31st · light" :setup-app="() => setTheme('light')">
      <RepeatBuilder
        title="Custom repeat for “Pay rent”"
        :controls="{ ...base, interval: 1, freq: 'monthly', end: 'count', count: 12 }"
        text="every month on the 31st 12 times"
        :anchors="[anchors[0]]"
        :week-start="1"
        :today="FIXTURE_TODAY"
        :problem="null"
        :preview="monthly"
        :warnings="warning"
        ready
        :finger="false"
      />
    </Variant>
  </Story>
</template>
