<script setup lang="ts">
import ViewHeader from '../components/ViewHeader.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="ViewHeader" group="list">
    <Variant title="Today">
      <ThemePair width="900px"><ViewHeader title="Today" icon="star" tone="star" :filled="true" subtitle="Sunday, 27 September" filter-summary="do ≤ today · open · by project" /></ThemePair>
    </Variant>
    <Variant title="with a mouse: New task (ADR 187)">
      <ThemePair width="900px"><ViewHeader title="Today" icon="star" tone="star" :filled="true" subtitle="Sunday, 27 September" filter-summary="do ≤ today · open · by project" :new-task="true" /></ThemePair>
    </Variant>
  </Story>
</template>
