<script setup lang="ts">
import Toast from '../components/Toast.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Toast" group="feedback">
    <Variant title="drop with undo">
      <ThemePair width="560px" height="96px"><Toast message="do → Sun 27 Sep · deadline → Sun 4 Oct" action-label="Undo" /></ThemePair>
    </Variant>
    <Variant title="message only">
      <ThemePair width="560px" height="96px"><Toast message="Already in This week" /></ThemePair>
    </Variant>
  </Story>
</template>
