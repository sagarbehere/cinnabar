<script setup lang="ts">
// [UI-23] [UI-80] A recovery phrase as its numbered words, as many to a row as fit, four in a wide dialog: where sync is set up, and in Add a device.
// The numbers stay out of a selection, so copying the words copies what Join reads (ADR 149).
import { computed } from 'vue';

const props = defineProps<{ phrase: string }>();
const words = computed(() => props.phrase.split(' '));
</script>

<template>
  <ol class="phrase-words" aria-label="Recovery phrase">
    <li v-for="(w, i) in words" :key="i">
      <span class="n no-select">{{ i + 1 }}</span
      >{{ w }}
    </li>
  </ol>
</template>

<style scoped>
.phrase-words {
  display: grid;

  /* B-97, review F3 of ea2d923: as many columns as hold a number and the longest word (8 letters, monospace), so a word
     never falls under its number, at any text size; four across where they fit */
  grid-template-columns: repeat(auto-fill, minmax(calc(1.6em + 8ch), 1fr));
  gap: var(--space-1) var(--space-3);
  margin: 0;
  padding: var(--space-3);
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.n {
  display: inline-block;
  width: var(--phrase-number-w);
  margin-right: var(--space-2);
  font-size: var(--text-hint);
  color: var(--mute);
  text-align: right;
}
</style>
