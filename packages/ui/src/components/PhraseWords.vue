<script setup lang="ts">
// [UI-23] [UI-80] A recovery phrase as its numbered words, four to a row (three on the phone): where sync is set up, and in Add a device.
// The numbers stay out of a selection, so copying the words copies what Join reads (ADR 149).
import { computed } from 'vue';

const props = defineProps<{ phrase: string }>();
const words = computed(() => props.phrase.split(' '));
</script>

<template>
  <ol class="phrase-words" aria-label="Recovery phrase">
    <li v-for="(w, i) in words" :key="i"><span class="n">{{ i + 1 }}</span>{{ w }}</li>
  </ol>
</template>

<style scoped>
.phrase-words {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px 10px;
  margin: 0;
  padding: 12px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.n {
  display: inline-block;
  user-select: none; /* [UI-80] ADR 149: a selection copies the words, not their numbers */
  /* stylelint-disable-next-line property-no-vendor-prefix -- WebKit (Safari, the Mac app's webview) still ignores the unprefixed one: the [UI-80] selection test fails there without it */
  -webkit-user-select: none;
  width: 18px;
  margin-right: 6px;
  font-size: var(--text-hint);
  color: var(--mute);
  text-align: right;
}

/* B-97: the phone's sheet is too narrow for four, a word and its number apart: three, in the same order */
:root[data-arrangement='phone'] .phrase-words {
  grid-template-columns: repeat(3, 1fr);
}
</style>
