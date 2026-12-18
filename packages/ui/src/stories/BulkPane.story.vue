<script setup lang="ts">
import { asPropId } from '@cinnabar/filter';
import type { PropertyField } from '../components/PropertyEditor.vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import BulkPane from '../components/BulkPane.vue';
import { paneDate } from '../logic/format';
import ThemePair from './ThemePair.vue';
import { repeatRows } from './sample';

// [UI-51] Three tasks: today's do date, different due dates, the same deadline, one shared tag. Dates read as
// in the single-task pane (R-34): "Today" with the star, a deadline in red.
const today = FIXTURE_TODAY;
const on = (day: string) => paneDate({ day, time: null, elsewhere: null }, today, '24h');
const dates = [
  { field: 'do_date', value: on(today), mixed: false },
  { field: 'due_date', value: null, mixed: true },
  { field: 'deadline', value: on('2026-10-03'), mixed: false },
] as const;
const tags = { text: '#admin', mixed: false };
const properties = [
  {
    id: asPropId('p-priority'),
    name: 'Priority',
    type: 'select',
    value: 'p1',
    display: 'P1',
    mixed: false,
    setWithP: true,
  },
  { id: asPropId('p-estimate'), name: 'Estimate', type: 'duration', value: null, display: null, mixed: true },
] satisfies (PropertyField & { mixed: boolean })[];
/** [UI-51] ADR 151: Inbox differs among them; none sets Someday of its own. */
const flags = [
  { field: 'inbox', own: null, mixed: true, follow: 'As parent' },
  { field: 'someday', own: null, mixed: false, follow: 'As parent' },
] as const;
</script>

<template>
  <Story title="BulkPane" group="detail">
    <Variant title="three tasks selected">
      <ThemePair height="620px"
        ><BulkPane
          :count="3"
          :ids="['a', 'b', 'c']"
          :live="() => true"
          :dates="dates"
          :tags="tags"
          :today="today"
          :properties="properties"
          :flags="flags"
          :repeat="repeatRows.mixed"
          :all-done="false"
          kind="task"
          :kind-mixed="true"
          style="height: 100%"
      /></ThemePair>
    </Variant>
  </Story>
</template>
