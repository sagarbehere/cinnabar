<script setup lang="ts">
// [UI-87] The top of a phone screen on the stack (Settings', Help's, the Trash's): "‹" (`app.back`) at the top left, naming the screen
// under it when there is one, and the screen's title below, as a view's list has them ([UI-24]).
import { ref } from 'vue';
import BarBack from './BarBack.vue';

defineProps<{
  /** The screen under this one, which "‹" names; none: the chevron alone. */
  under?: string | undefined;
  /** This screen's title; none where its content has its own (an item's panel). */
  title?: string | undefined;
}>();

const back = ref<{ focus: () => void }>();
/** [UI-87] A deeper screen coming up takes the focus at its "‹". */
defineExpose({ focus: () => back.value?.focus() });
</script>

<template>
  <header class="phone-top">
    <BarBack v-if="under" ref="back" command="app.back">{{ under }}</BarBack>
    <BarBack v-else ref="back" command="app.back" icon />
    <h1 v-if="title" class="title screen-title">{{ title }}</h1>
  </header>
</template>

<style scoped>
.phone-top {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: var(--space-1) calc(var(--margin-screen) - var(--space-3)) var(--space-2); /* its title's words on the edge */
}

.title {
  padding: 0 var(--space-3);
}
</style>
