<script setup lang="ts">
import { asPropId } from '@cinnabar/filter';
import type { PropertyField } from '../components/PropertyEditor.vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import DetailPane from '../components/DetailPane.vue';
import { paneDate } from '../logic/format';
import ThemePair from './ThemePair.vue';
import { repeatRows } from './sample';

const task = {
  id: 'sql',
  title: 'Raw SQL WHERE through Kysely',
  status: 'open' as const,
  kind: 'task' as const,
  // [UI-98] a deadline set at 17:00 in London, seen from a zone an hour ahead (D108)
  dates: {
    do_date: paneDate({ day: FIXTURE_TODAY, time: null, elsewhere: null }, FIXTURE_TODAY, '24h'),
    due_date: null,
    deadline: paneDate(
      { day: '2026-10-03', time: '18:00', elsewhere: { zone: 'Europe/London', day: '2026-10-03', time: '17:00' } },
      FIXTURE_TODAY,
      '24h',
    ),
  },
  notes:
    'Confirm a saved view can pass a read-only WHERE clause against tasks_v, and that the live query re-runs when a sync arrives.',
  tags: ['sync', 'spike'],
  footer: 'Created 25 Sep · updated by agent Hermes 2h ago',
  inherited: { deadline: 'Evolu spike' },
  flags: {
    inbox: { own: null, effective: false, follow: 'Not set (no)' },
    someday: { own: null, effective: false, follow: 'Not set (no)' },
  },
  repeat: repeatRows.next,
};
/** [UI-123] A dismissed reminder: its bell dimmed, its title muted, its Kind row saying Reminder. */
const reminder = {
  ...task,
  id: 'birthday',
  title: 'Mum’s birthday',
  status: 'done' as const,
  kind: 'reminder' as const,
  notes: null,
  tags: [],
  inherited: undefined,
  repeat: undefined,
};
const properties = [
  { id: asPropId('p-priority'), name: 'Priority', type: 'select', value: 'p1', display: 'P1', setWithP: true },
  { id: asPropId('p-energy'), name: 'Energy', type: 'select', value: 'high', display: 'High' },
  { id: asPropId('p-estimate'), name: 'Estimate', type: 'duration', value: 60, display: '1h' },
  { id: asPropId('p-context'), name: 'Context', type: 'multi_select', value: ['laptop'], display: 'Laptop' },
] satisfies PropertyField[];
</script>

<template>
  <Story title="DetailPane" group="detail">
    <Variant title="task with properties">
      <ThemePair height="760px"
        ><DetailPane
          :task="task"
          :live="() => true"
          :breadcrumb="['Todo app', 'Evolu spike']"
          :properties="properties"
          :today="FIXTURE_TODAY"
          style="height: 100%"
      /></ThemePair>
    </Variant>
    <Variant title="a deep path">
      <!-- [UI-05] long names, four levels: the path wraps, its nearest parent whole -->
      <ThemePair height="760px"
        ><DetailPane
          :task="task"
          :live="() => true"
          :breadcrumb="[
            'Home renovation and repairs for the whole house',
            'Renovate the kitchen before the summer',
            'Order the cabinets and the worktops',
            'Measure every wall and the window openings',
          ]"
          :properties="properties"
          :today="FIXTURE_TODAY"
          style="height: 100%"
      /></ThemePair>
    </Variant>
    <Variant title="a dismissed reminder [UI-123]">
      <ThemePair height="560px"
        ><DetailPane
          :task="reminder"
          :live="() => true"
          :breadcrumb="['Family']"
          :properties="[]"
          :today="FIXTURE_TODAY"
          style="height: 100%"
      /></ThemePair>
    </Variant>
  </Story>
</template>
