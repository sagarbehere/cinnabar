<script setup lang="ts">
import { FILTER_HELP, FILTER_HELP_NOTES } from '@cinnabar/core';
import FilterSyntaxHelp from '../components/FilterSyntaxHelp.vue';
import HelpPane from '../components/HelpPane.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="HelpPane" group="list">
    <Variant title="filter syntax">
      <ThemePair width="408px" height="900px">
        <HelpPane title="Filter syntax" lead="For view filters and the quick filter."
          ><FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES"
        /></HelpPane>
      </ThemePair>
    </Variant>
  </Story>
</template>
