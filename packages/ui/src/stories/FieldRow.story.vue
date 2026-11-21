<script setup lang="ts">
import FieldRow from '../components/FieldRow.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="FieldRow" group="detail">
    <Variant title="label and value"
      ><ThemePair width="344px"><FieldRow label="Estimate">1h</FieldRow></ThemePair></Variant
    >
  </Story>
</template>
