<script setup lang="ts">
import DisclosureChevron from '../components/DisclosureChevron.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="DisclosureChevron" group="rows">
    <Variant title="expanded"><ThemePair><DisclosureChevron :expanded="true" label="Collapse" /></ThemePair></Variant>
    <Variant title="collapsed"><ThemePair><DisclosureChevron :expanded="false" label="Expand" /></ThemePair></Variant>
  </Story>
</template>
