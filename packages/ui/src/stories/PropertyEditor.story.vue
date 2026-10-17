<script setup lang="ts">
import PropertyEditor, { type PropertyField } from '../components/PropertyEditor.vue';
import ThemePair from './ThemePair.vue';

const fields = [
  { key: 'priority', name: 'Priority', type: 'select', value: 'p1', display: 'P1' },
  { key: 'energy', name: 'Energy', type: 'select', value: null, display: null },
  { key: 'estimate', name: 'Estimate', type: 'duration', value: 90, display: '1h 30m' },
  { key: 'waiting_on', name: 'Waiting on', type: 'text', value: 'Accountant', display: 'Accountant' },
  { key: 'billable', name: 'Billable', type: 'boolean', value: true, display: 'billable' },
] satisfies PropertyField[];
</script>

<template>
  <Story title="PropertyEditor" group="detail">
    <Variant v-for="f in fields" :key="f.key" :title="`${f.type}: ${f.name}`">
      <ThemePair width="240px"><PropertyEditor :field="f" :subject="['task']" /></ThemePair>
    </Variant>
  </Story>
</template>
