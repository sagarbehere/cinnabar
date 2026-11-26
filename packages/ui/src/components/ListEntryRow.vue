<script setup lang="ts">
// [CMD-27] [UI-52] The new task's entry as a row of the task list: its place at its indent, an empty checkbox, the text
// (EntryField), and once there's a title to save, which key finishes and which adds another (ADR 026).
import { computed, useId } from 'vue';
import { ENTRY_ROW_KEYS, type QuickEntry } from '@cinnabar/core';
import { useKeyGlyphs, useKeyText } from '../logic/key-hints';
import type { QuickContext } from '../logic/quick-entry';
import EntryField from './EntryField.vue';

const props = defineProps<{
  depth: number;
  placeholder: string | undefined;
  quick: QuickContext;
  /** [UI-66] The main pointer is a finger. */
  finger: boolean | undefined;
  /** The list's ref for the field, which it asks for the focus. */
  fieldRef: (field: unknown) => void;
}>();
const emit = defineEmits<{ parsed: [q: QuickEntry] }>();
const text = defineModel<string>({ required: true });

const keyText = useKeyText(); // [UI-52] the hint's keys as this platform shows them
const glyphs = useKeyGlyphs(); // [UI-86] the hint is keys alone, so it goes with them
/** The hint's id, for the field's `aria-describedby` (never a fixed id). */
const hintId = useId();
/** [UI-52] Once there's a title to save; [UI-86] its keys alone, so not while the glyphs are hidden. */
const hintShown = computed(() => !!text.value.trim() && glyphs());
</script>

<template>
  <div class="entry" :style="{ paddingLeft: `calc(var(--row-pad) + ${props.depth} * var(--indent))` }">
    <span class="entry-gutter" />
    <span class="entry-circle" aria-hidden="true" />
    <EntryField
      :ref="fieldRef"
      v-model="text"
      :placeholder="placeholder"
      :label="`${placeholder ?? 'New task'} title`"
      :described-by="hintShown ? hintId : undefined"
      v-bind="quick"
      :finger="finger"
      @parsed="(q) => emit('parsed', q)"
    />
    <!-- [UI-52] Once there's a title to save: which key finishes and which adds another (ADR 026). -->
    <span v-if="hintShown" :id="hintId" class="entry-hint"
      ><b>{{ keyText(ENTRY_ROW_KEYS.finish) }}</b> done <span class="sep">·</span>{{ ' '
      }}<b>{{ keyText(ENTRY_ROW_KEYS.another) }}</b> add another</span
    >
  </div>
</template>

<style scoped>
.entry {
  display: flex;
  align-items: flex-start;
  gap: var(--row-gap);
  min-height: var(--row-h);
  padding-right: var(--row-pad);
}

.entry-gutter {
  width: var(--row-gutter);
  flex-shrink: 0;
}

.entry-circle {
  width: var(--check-size);
  height: var(--check-size);
  flex-shrink: 0;
  box-sizing: border-box;
  border: 1.5px dashed var(--mute);
  border-radius: 50%;
}

.entry-hint {
  line-height: 1.5; /* 18px at its 12px; it scales with the text (R-333) */
  flex-shrink: 0;
  font-size: var(--text-hint);
  color: var(--mute);
  white-space: nowrap;
}

.entry-hint b {
  font-weight: 500;
}

.entry-hint .sep {
  margin: 0 4px;
}

/* [UI-52] A narrow list keeps the whole row for the title. */
@container list (width < 560px) {
  .entry-hint {
    display: none;
  }
}

/* [UI-68] Level with the text's line, above the summary line. */
.entry > .entry-gutter,
.entry > .entry-hint {
  margin-top: calc((var(--row-h) - 1.5 * var(--text-hint)) / 2); /* the hint's line (its line-height, below) */
}

/* A row's checkbox, centred in a row's `--row-box` cell as TaskRow's is. */
.entry > .entry-circle {
  margin: calc((var(--row-h) - var(--check-size)) / 2) calc((var(--row-box) - var(--check-size)) / 2) 0;
}
</style>
