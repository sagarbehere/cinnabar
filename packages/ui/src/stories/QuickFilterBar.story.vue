<script setup lang="ts">
import QuickFilterBar from '../components/QuickFilterBar.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="QuickFilterBar" group="list">
    <Variant title="a filter">
      <ThemePair width="760px"
        ><QuickFilterBar text="#calls" count="1 of 11 shown" :can-save="true" :focus-key="0"
      /></ThemePair>
    </Variant>
    <Variant title="words in the title">
      <ThemePair width="760px"
        ><QuickFilterBar
          text="invoice"
          count="2 of 11 shown"
          note="Titles containing “invoice”"
          :can-save="true"
          :focus-key="0"
      /></ThemePair>
    </Variant>
    <Variant title="empty">
      <ThemePair width="760px"><QuickFilterBar text="" count="11 tasks" :can-save="false" :focus-key="0" /></ThemePair>
    </Variant>
    <Variant title="not a filter yet">
      <ThemePair width="760px"
        ><QuickFilterBar
          text="invoice &amp;"
          count="2 of 11 shown"
          note="Not a filter yet"
          why="Expected a filter after &amp;"
          :can-save="true"
          :focus-key="0"
      /></ThemePair>
    </Variant>
  </Story>
</template>
