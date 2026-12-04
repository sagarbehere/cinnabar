<script setup lang="ts">
// [UI-59] The quick filter (ADR 030): a tinted bar between the header and the list while it's on, and under it a line of
// its own for what it says about the text, kept while it's open (blank when there's nothing to say), so nothing typed
// moves the list (ADR 249's amendment). Under 560px its words go on one line under the field, never wrapping.
import { useCommand, useKeyHint } from '../logic/key-hints';
import { QUICK_FILTER_KEYS } from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { nextTick, onMounted, ref, watch } from 'vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

const props = defineProps<{
  text: string;
  /** "3 of 9 shown" ([UI-59], ADR 248), or the view's count while nothing is typed. */
  count: string;
  /** How the text was read ("Titles containing …", "Not a filter yet: <why>", [UI-86]), if worth saying: the line under the bar. */
  note?: string | null | undefined;
  /** The text isn't a filter yet: *Syntax* is offered after the reason, on the note's line. */
  syntax?: boolean | undefined;
  /** Something to save: the text is (or was) a filter. */
  canSave: boolean;
  /** Changes when the field should take the focus again (`F` while it's open); 0: opened without taking it ([UI-66]). */
  focusKey: number;
}>();
/** `down`: ↓ moved into the list, whose selection it moves (`selection.down`, run here, ADR 164); the app gives the list the focus. */
const emit = defineEmits<{ input: [text: string]; close: []; down: [] }>();
const { run } = useCommand();

const field = ref<HTMLInputElement | null>(null);
const focus = () => nextTick(() => field.value?.focus());
onMounted(() => props.focusKey > 0 && focus());
watch(() => props.focusKey, focus);

// [UI-59] Its field's keys (ADR 102, `QUICK_FILTER_KEYS`): Esc closes it, ↓ goes down to the list.
useFieldKeys(
  'field',
  () => field.value,
  bindKeys(QUICK_FILTER_KEYS, {
    close: () => () => emit('close'),
    down: () => () => (emit('down'), run('selection.down', {})),
  }),
);
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <div class="quick" role="search" aria-label="Quick filter">
    <div class="bar">
      <Icon name="list-filter" size="s" class="icon" />
      <input
        ref="field"
        class="field"
        :value="text"
        aria-label="Quick filter"
        placeholder="Any filter (#calls, do <= today, priority >= P2, …) or words from a title"
        spellcheck="false"
        autocomplete="off"
        @input="emit('input', ($event.target as HTMLInputElement).value)"
      />
      <!-- its words: in the bar's row when wide (`display: contents`), one line of their own under the field when narrow -->
      <span class="words">
        <span class="count" :title="count">{{ count }}</span>
        <CommandButton
          v-slot="{ label }"
          command="view.saveQuickFilter"
          class="text-button save"
          :disabled="!canSave"
          >{{ label }}</CommandButton
        >
        <!-- Not a CommandButton: Esc closing the bar is its own scope's key (QUICK_FILTER_KEYS), not a command's -->
        <button
          type="button"
          class="close bare-button press-box"
          aria-label="Close quick filter"
          :title="hint('Close', QUICK_FILTER_KEYS.close)"
          @click="emit('close')"
        >
          <Icon name="close" size="s" />
        </button>
      </span>
    </div>
    <!-- a no-break space keeps the line's height while it says nothing -->
    <p class="note-line">
      <span class="note" :title="note ?? undefined">{{ note || '\u00a0' }}</span>
      <CommandButton v-if="syntax" command="help.filterSyntax" class="text-button syntax press-around"
        >Syntax</CommandButton
      >
    </p>
  </div>
</template>

<style scoped>
.quick {
  container: quick / inline-size;
}

.bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--quick-bar-h);
  margin: var(--space-1) calc(var(--margin-screen) - var(--row-pad)) var(--space-2); /* the list's edges */
  padding: 0 var(--space-2) 0 var(--space-3);
  border-radius: var(--radius-row);
  background: var(--acc-soft);
  color: var(--ink);
  font-size: var(--text-ui);
}

.note-line {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  margin: calc(-1 * var(--space-1)) calc(var(--margin-screen) - var(--row-pad)) var(--space-2);
  padding-left: var(--space-3); /* under the field's icon */
  font-size: var(--text-note);
  line-height: var(--leading-text);
  height: calc(
    var(--leading-text) * var(--text-note)
  ); /* one line, set: a glyph from a fallback font (“ ”) never makes it taller */
}

.note {
  min-width: 0;
  color: var(--mute);
  white-space: nowrap;
  overflow-x: clip;
  text-overflow: ellipsis;
}

/* a text line's height under a finger too, so its appearing never makes the line taller; its press area is still a
   finger's ([UI-32], `.press-around`) */
.syntax {
  flex: none;
  min-height: 0;
  font-size: var(--text-note);
}

.icon {
  flex: none;
  color: var(--acc);
}

.field {
  flex: 1;
  min-width: var(--quick-field-min-w);
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--text-field-ui);
}

.field::placeholder {
  color: var(--mute);
}

.count {
  flex: 0 1 auto; /* the first to give way, under 560px at a large text size */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--text-count);
  color: var(--mute);
  white-space: nowrap;
}

.save {
  flex: none;
  font-size: var(--text-control-small);
  white-space: nowrap;
}

.save:disabled {
  color: var(--mute);
  cursor: default;
}

.close {
  flex: none;
  padding: var(--space-1);
}

.words {
  display: contents;
}

/* Too narrow for the field and its words on one line (the phone, 390px: the × went past the bar's end and the field was
   squeezed to a few letters): the field takes the first line beside its icon, and its words (the count, Save as view,
   the ×) one line under it, never wrapping (ADR 249's amendment): the count gives way first. */
@container quick (width < 560px) {
  .bar {
    flex-wrap: wrap;
    row-gap: 0;
    height: auto;
    margin-inline: var(--row-pad);
  }

  .field {
    flex: 1 1 calc(100% - 40px);
    height: var(--quick-bar-h);
  }

  .note-line {
    margin-inline: var(--row-pad);
  }

  .words {
    flex: 1 0 100%;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    height: max(var(--quick-bar-h), var(--press-min)); /* set, not grown by Syntax's press under a finger ([UI-32]) */
  }

  .close {
    margin-left: auto;
  }
}
</style>
