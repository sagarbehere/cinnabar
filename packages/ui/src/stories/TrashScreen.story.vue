<script setup lang="ts">
import TrashScreen, { type TrashRow } from '../components/TrashScreen.vue';
import ThemePair from './ThemePair.vue';

const rows: TrashRow[] = [
  { id: 'a', title: 'Plan trip to Lisbon', subtasks: 4, when: 'Today 14:05' },
  { id: 'b', title: 'Call the plumber about the kitchen tap', subtasks: 0, when: 'Today 09:12' },
  { id: 'c', title: 'Old notes on the garden', subtasks: 1, when: 'Mon 28 Sep' },
  { id: 'd', title: 'Draft of the newsletter', subtasks: 0, when: 'Mon 21 Sep' },
];
</script>

<template>
  <Story title="TrashScreen" group="list">
    <Variant title="with a selected row">
      <ThemePair width="760px" height="360px"><TrashScreen :rows="rows" selected="b" :menu="[]" /></ThemePair>
    </Variant>
    <Variant title="empty">
      <ThemePair width="760px" height="240px"><TrashScreen :rows="[]" :selected="null" :menu="[]" /></ThemePair>
    </Variant>
  </Story>
</template>
