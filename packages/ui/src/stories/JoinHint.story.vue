<script setup lang="ts">
import JoinHint from '../components/JoinHint.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="JoinHint" group="list">
    <Variant title="under an empty list">
      <ThemePair width="560px" height="80px"><JoinHint /></ThemePair>
    </Variant>
  </Story>
</template>
