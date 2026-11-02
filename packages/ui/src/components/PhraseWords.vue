<script setup lang="ts">
// [UI-23] [UI-80] A recovery phrase as its numbered words, four to a row (three where narrower, the phone's sheet): where sync is set up, and in Add a device.
// The numbers stay out of a selection, so copying the words copies what Join reads (ADR 149).
import { computed } from 'vue';

const props = defineProps<{ phrase: string }>();
const words = computed(() => props.phrase.split(' '));
</script>

<template>
  <div class="phrase-room">
    <ol class="phrase-words" aria-label="Recovery phrase">
      <li v-for="(w, i) in words" :key="i"><span class="n">{{ i + 1 }}</span>{{ w }}</li>
    </ol>
  </div>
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

/* B-97, R-353: too narrow for four, a word and its number apart (the phone's sheet): three, in the same order. 380px:
   four of the longest word (8 letters) with their numbers; the desktop's dialog gives it 400. */
.phrase-room {
  container: phrase / inline-size;
}

@container phrase (width < 380px) {
  .phrase-words {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
