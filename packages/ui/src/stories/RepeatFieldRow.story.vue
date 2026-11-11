<script setup lang="ts">
import RepeatFieldRow from '../components/RepeatFieldRow.vue';
import ThemePair from './ThemePair.vue';
import { repeatRows } from './sample';
</script>

<template>
  <Story title="RepeatFieldRow" group="detail">
    <Variant title="each kind, at the pane's width [UI-103]">
      <ThemePair width="360px">
        <RepeatFieldRow v-for="(row, kind) in repeatRows" :key="kind" :repeat="row" />
      </ThemePair>
    </Variant>
  </Story>
</template>
