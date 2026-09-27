<script setup lang="ts">
import Checkbox from '../components/Checkbox.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Checkbox" group="rows">
    <Variant v-for="status in ['open', 'done', 'cancelled']" :key="status" :title="status">
      <ThemePair><Checkbox :status="status" :label="`A ${status} task`" /></ThemePair>
    </Variant>
  </Story>
</template>
