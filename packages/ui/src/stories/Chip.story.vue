<script setup lang="ts">
import Chip from '../components/Chip.vue';
import ThemePair from './ThemePair.vue';

const all = [
  { kind: 'open', text: '4', tone: 'plain', label: '4 open subtasks, at all levels' },
  { kind: 'tag', text: '#sync', tone: 'accent' },
  { kind: 'prop', text: 'P1', tone: 'plain' },
  { kind: 'due', text: 'Due Wed', tone: 'plain' },
  { kind: 'due', text: 'Due 20 Sep', tone: 'red' },
  { kind: 'deadline', text: 'Sat 3 Oct', tone: 'red' },
  { kind: 'overdue', text: 'Overdue', tone: 'red' },
] as const;
</script>

<template>
  <Story title="Chip" group="rows">
    <Variant title="all kinds">
      <ThemePair
        ><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
          <Chip v-for="(c, i) in all" :key="i" :chip="c" /></div
      ></ThemePair>
    </Variant>
  </Story>
</template>
