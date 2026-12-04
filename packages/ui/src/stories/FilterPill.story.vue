<script setup lang="ts">
import FilterPill from '../components/FilterPill.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="FilterPill" group="list">
    <Variant title="short"
      ><ThemePair><FilterPill summary="open · #someday · by project" /></ThemePair
    ></Variant>
    <Variant title="long: whole, no cap of its own (ADR 249)"
      ><ThemePair
        ><FilterPill
          summary="do in this week · open · (#work | #vps | priority ≥ P2) · deadline within next 7d" /></ThemePair
    ></Variant>
  </Story>
</template>
