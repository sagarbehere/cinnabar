<script setup lang="ts">
import Icon from '../components/Icon.vue';
import ThemePair from './ThemePair.vue';

const names = [
  'inbox',
  'star',
  'calendar',
  'week',
  'layers',
  'archive',
  'check',
  'search',
  'plus',
  'filter',
  'options',
  'flag',
  'more',
  'bot',
] as const;
</script>

<template>
  <Story title="Icon" group="basics">
    <Variant title="all">
      <ThemePair
        ><div style="display: flex; flex-wrap: wrap; gap: 12px">
          <Icon v-for="n in names" :key="n" :name="n" :size="18" /></div
      ></ThemePair>
    </Variant>
  </Story>
</template>
