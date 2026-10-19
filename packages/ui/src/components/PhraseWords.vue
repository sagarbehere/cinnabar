<script setup lang="ts">
// [UI-23] [UI-80] A recovery phrase as its numbered words, four to a row: where sync is set up, and in Add a device.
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
  width: 18px;
  margin-right: 6px;
  font-size: var(--text-hint);
  color: var(--mute);
  text-align: right;
}
</style>
