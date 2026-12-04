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
/** [UI-94] The largest text size, as Settings → General sets it (`--title-size`). */
const largestText = () => document.documentElement.style.setProperty('--title-size', '24');
</script>

<template>
  <Story title="ViewHeader" group="list">
    <Variant title="Today">
      <ThemePair width="1000px"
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
      <ThemePair width="1000px"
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
    <Variant title="narrow, two selected: the actions under the title (ADR 249)">
      <ThemePair width="700px"
        ><ViewHeader
          title="All tasks"
          icon="list"
          date="Sunday, 27 September"
          :count="['23 tasks', '1 in Someday']"
          :selected="2"
          filter-summary="all tasks · by top-level task"
          :new-task="true"
          :menu="menu"
      /></ThemePair>
    </Variant>
    <Variant title="at 24px, 1000px wide: under 52em, the actions under the title (ADR 249)" :setup-app="largestText">
      <ThemePair width="1000px"
        ><ViewHeader
          title="Everything due before the quarter closes"
          icon="list"
          date="Wednesday, 30 September"
          :count="['123 tasks', '12 in Someday']"
          :selected="12"
          filter-summary="open · (do ≤ today | due ≤ today | deadline ≤ today) · by top-level task"
          :new-task="true"
          :menu="menu"
      /></ThemePair>
    </Variant>
  </Story>
</template>
