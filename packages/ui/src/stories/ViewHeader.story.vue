<script setup lang="ts">
import ViewHeader from '../components/ViewHeader.vue';
import ThemePair from './ThemePair.vue';
import type { MenuItem } from '../logic/menu';

/** [UI-04] ADR 188: the view's "⋯" menu, as the store builds it. */
const menu: MenuItem[] = [
  { id: 'view.edit', label: 'Edit view…' },
  { id: 'view.collapseAll', label: 'Collapse all', separator: true },
  { id: 'view.expandAll', label: 'Expand all' },
];
</script>

<template>
  <Story title="ViewHeader" group="list">
    <Variant title="Today">
      <ThemePair width="900px"
        ><ViewHeader
          title="Today"
          icon="star"
          tone="star"
          :filled="true"
          date="Sunday, 27 September"
          :count="['1 task', '8 in Someday']"
          filter-summary="do ≤ today · open · by project"
          :menu="menu"
      /></ThemePair>
    </Variant>
    <Variant title="with a mouse: New task (ADR 187)">
      <ThemePair width="900px"
        ><ViewHeader
          title="Today"
          icon="star"
          tone="star"
          :filled="true"
          date="Sunday, 27 September"
          filter-summary="do ≤ today · open · by project"
          :new-task="true"
          :menu="menu"
      /></ThemePair>
    </Variant>
  </Story>
</template>
