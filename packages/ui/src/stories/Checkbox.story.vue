<script setup lang="ts">
import { STATUS_VALUES } from '@cinnabar/filter';
import Checkbox from '../components/Checkbox.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Checkbox" group="rows">
    <Variant v-for="status in STATUS_VALUES" :key="status" :title="status">
      <ThemePair><Checkbox :status="status" kind="task" :title="`A ${status} task`" /></ThemePair>
    </Variant>
  </Story>
</template>
