<script setup lang="ts">
import BulkPane from '../components/BulkPane.vue';
import ThemePair from './ThemePair.vue';

// [UI-51] Three tasks: the same do date, different due dates, one shared tag.
const fields = [
  { kind: 'do_date', label: 'Do date', text: 'Today', mixed: false },
  { kind: 'due_date', label: 'Due', text: null, mixed: true },
  { kind: 'deadline', label: 'Deadline', text: null, mixed: false },
  { kind: 'tags', label: 'Tags', text: '#admin', mixed: false },
] as const;
const properties = [
  { key: 'priority', name: 'Priority', type: 'select', value: 'p1', display: 'P1', mixed: false },
  { key: 'estimate', name: 'Estimate', type: 'duration', value: null, display: null, mixed: true },
];
</script>

<template>
  <Story title="BulkPane" group="detail">
    <Variant title="three tasks selected">
      <ThemePair height="620px"><BulkPane :count="3" :fields="fields" :properties="properties" :all-done="false" style="height: 100%" /></ThemePair>
    </Variant>
  </Story>
</template>
