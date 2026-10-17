<script setup lang="ts">
import type { PropertyField } from '../components/PropertyEditor.vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import BulkPane from '../components/BulkPane.vue';
import ThemePair from './ThemePair.vue';

// [UI-51] Three tasks: today's do date, different due dates, the same deadline, one shared tag. Dates read as
// in the single-task pane (R-34): "Today" with the star, a deadline in red.
const today = FIXTURE_TODAY;
const dates = [
  { field: 'do_date', value: today, mixed: false },
  { field: 'due_date', value: null, mixed: true },
  { field: 'deadline', value: '2026-10-03', mixed: false },
] as const;
const tags = { text: '#admin', mixed: false };
const properties = [
  { key: 'priority', name: 'Priority', type: 'select', value: 'p1', display: 'P1', mixed: false, setWithP: true },
  { key: 'estimate', name: 'Estimate', type: 'duration', value: null, display: null, mixed: true },
] satisfies (PropertyField & { mixed: boolean })[];
</script>

<template>
  <Story title="BulkPane" group="detail">
    <Variant title="three tasks selected">
      <ThemePair height="620px"><BulkPane :count="3" :ids="['a', 'b', 'c']" :dates="dates" :tags="tags" :today="today" :properties="properties" :all-done="false" style="height: 100%" /></ThemePair>
    </Variant>
  </Story>
</template>
