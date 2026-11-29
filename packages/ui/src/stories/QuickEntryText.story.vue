<script setup lang="ts">
// [UI-68] [UI-71] What quick entry reads, as the entry row and Help's example draw it: the tinted
// text and the line saying what Enter creates (or saves, [CMD-44]).
import { parseQuickEntry } from '@cinnabar/core';
import QuickEntrySummary from '../components/QuickEntrySummary.vue';
import QuickEntryText from '../components/QuickEntryText.vue';
import { quickSummary } from '../logic/quick-entry';
import ThemePair from './ThemePair.vue';

const today = '2026-09-30';
const read = (text: string) => {
  const q = parseQuickEntry(text, { properties: [], today, weekStart: 1 });
  return { text, q, summary: quickSummary(q, [], { today, timeFormat: '24h' }, [], true) };
};
const created = read('Call Mom about the insurance #calls tomorrow due next fri');
const untitled = read('#calls tomorrow');
const saved = read('Renew the passport deadline fri');
</script>

<template>
  <Story title="QuickEntryText" group="list">
    <Variant title="tinted, creates">
      <ThemePair width="560px">
        <div class="box"><QuickEntryText :text="created.text" :spans="created.q.spans" /></div>
        <QuickEntrySummary v-if="created.summary" :summary="created.summary" />
      </ThemePair>
    </Variant>
    <Variant title="needs a title">
      <ThemePair width="560px">
        <div class="box"><QuickEntryText :text="untitled.text" :spans="untitled.q.spans" /></div>
        <QuickEntrySummary v-if="untitled.summary" :summary="untitled.summary" />
      </ThemePair>
    </Variant>
    <Variant title="saves, editing in the row">
      <ThemePair width="560px">
        <div class="box"><QuickEntryText :text="saved.text" :spans="saved.q.spans" /></div>
        <QuickEntrySummary v-if="saved.summary" :summary="saved.summary" editing />
      </ThemePair>
    </Variant>
  </Story>
</template>

<style scoped>
.box {
  padding: var(--space-half) var(--space-1);
  white-space: pre;
}
</style>
