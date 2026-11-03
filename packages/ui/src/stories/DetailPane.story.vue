<script setup lang="ts">
import { asPropId } from '@cinnabar/filter';
import type { PropertyField } from '../components/PropertyEditor.vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import DetailPane from '../components/DetailPane.vue';
import ThemePair from './ThemePair.vue';

const task = {
  id: 'sql', title: 'Raw SQL WHERE through Kysely', status: 'open' as const, do_date: FIXTURE_TODAY, due_date: null, deadline: '2026-10-03',
  notes: 'Confirm a saved view can pass a read-only WHERE clause against tasks_v, and that the live query re-runs when a sync arrives.',
  tags: ['sync', 'spike'], footer: 'Created 25 Sep · updated by Hermes 2h ago',
  inherited: { deadline: 'Evolu spike' },
  flags: { inbox: { own: null, effective: false, follow: 'Not set (no)' }, someday: { own: null, effective: false, follow: 'Not set (no)' } },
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
      <ThemePair height="760px"><DetailPane :task="task" :live="() => true" :breadcrumb="['Todo app', 'Evolu spike']" :properties="properties" :today="FIXTURE_TODAY" style="height: 100%" /></ThemePair>
    </Variant>
  </Story>
</template>
