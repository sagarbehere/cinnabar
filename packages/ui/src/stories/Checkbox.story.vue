<script setup lang="ts">
import { STATUS_VALUES, TASK_KINDS } from '@cinnabar/filter';
import Checkbox from '../components/Checkbox.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Checkbox" group="rows">
    <Variant v-for="status in STATUS_VALUES" :key="status" :title="status">
      <ThemePair><Checkbox :status="status" kind="task" :title="`A ${status} task`" /></ThemePair>
    </Variant>
    <!-- [UI-123] ADR 260, render B: a reminder's bell, open and dismissed -->
    <Variant title="reminder: open, dismissed">
      <ThemePair
        ><span v-for="status in STATUS_VALUES" :key="status" style="display: inline-flex; margin-right: 12px"
          ><Checkbox :status="status" :kind="TASK_KINDS[1]" :title="`A ${status} reminder`" /></span
      ></ThemePair>
    </Variant>
  </Story>
</template>
