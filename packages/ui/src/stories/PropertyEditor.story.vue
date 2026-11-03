<script setup lang="ts">
import { asPropId } from '@cinnabar/filter';
import PropertyEditor, { type PropertyField } from '../components/PropertyEditor.vue';
import ThemePair from './ThemePair.vue';

const fields = [
  { id: asPropId('p-priority'), name: 'Priority', type: 'select', value: 'p1', display: 'P1' },
  { id: asPropId('p-energy'), name: 'Energy', type: 'select', value: null, display: null },
  { id: asPropId('p-estimate'), name: 'Estimate', type: 'duration', value: 90, display: '1h 30m' },
  { id: asPropId('p-waiting_on'), name: 'Waiting on', type: 'text', value: 'Accountant', display: 'Accountant' },
  { id: asPropId('p-billable'), name: 'Billable', type: 'boolean', value: true, display: 'billable' },
] satisfies PropertyField[];
</script>

<template>
  <Story title="PropertyEditor" group="detail">
    <Variant v-for="f in fields" :key="f.id" :title="`${f.type}: ${f.name}`">
      <ThemePair width="240px"><PropertyEditor :field="f" :subject="['task']" :live="() => true" /></ThemePair>
    </Variant>
  </Story>
</template>
