<script setup lang="ts">
// [PROP-02] [UI-53] An option's label in Settings → Properties (R-79): a refresh doesn't overwrite it while it
// is typed in, and what was typed goes to the property and option it was typed for (`useDraft`; ADR 125).
import type { PropId } from '@cinnabar/filter';
import { ref } from 'vue';
import { useDraft } from '../logic/draft';
import { useEnterKey } from '../logic/keymap';

const props = defineProps<{
  label: string;
  property: PropId;
  option: string;
  /** Its place in the list, from 1: "Option 2". */
  place: number;
}>();
const emit = defineEmits<{ relabel: [property: PropId, option: string, label: string] }>();

const draft = useDraft({
  source: () => props.label,
  key: () => ({ property: props.property, option: props.option }),
  sameKey: (a, b) => a.property === b.property && a.option === b.option,
  save: (text, at) => emit('relabel', at.property, at.option, text),
});
const box = ref<HTMLInputElement>();
useEnterKey(() => box.value, draft.save);
/** An empty label isn't one ([PROP-02]): the stored label comes back. */
function end() {
  draft.end();
  if (!draft.text.value.trim()) draft.reset();
}
</script>

<template>
  <input
    ref="box"
    v-model="draft.text.value"
    class="label"
    :aria-label="`Option ${place}`"
    @focus="draft.start()"
    @blur="end"
  />
</template>

<style scoped>
.label {
  flex: 1;
  min-height: var(--press-min); /* [UI-32] a finger's press under one (R-267) */
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-field);
}
</style>
