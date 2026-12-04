<script setup lang="ts">
// [UI-59] The quick filter (ADR 030): a tinted bar between the header and the list while it's on.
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
  /** How the text was read ("Titles containing …", "Not a filter yet"), if worth saying. */
  note?: string | null | undefined;
  /** Why the text isn't a filter yet: written under the bar, where a touch reaches it, and shown when hovering the note ([UI-86]). */
  why?: string | null | undefined;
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
  <div class="quick">
    <div class="bar" role="search" aria-label="Quick filter">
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
      <span v-if="note" class="note" :class="{ why }" :title="why ?? undefined">{{ note }}</span>
      <CommandButton v-if="why" command="help.filterSyntax" class="text-button save">Syntax</CommandButton>
      <span class="count">{{ count }}</span>
      <CommandButton v-slot="{ label }" command="view.saveQuickFilter" class="text-button save" :disabled="!canSave">{{
        label
      }}</CommandButton>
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
    </div>
    <p v-if="note && why" class="why-text">{{ why }}</p>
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

.why-text {
  margin: calc(-1 * var(--space-1)) calc(var(--margin-screen) - var(--row-pad)) var(--space-2);
  font-size: var(--text-note);
  color: var(--mute);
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

.note,
.count {
  flex: none;
  font-size: var(--text-count);
  color: var(--mute);
  white-space: nowrap;
}

.note.why {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  cursor: help;
}

.note {
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 1;
  min-width: 0;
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

/* B-97: too narrow for the field and its words on one line (the phone, 390px: the × went past the bar's end and the
   field was squeezed to a few letters): the field takes the first line beside its icon, and what it reports (the note,
   Syntax, the count, Save as view, the ×) the lines below. */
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

  .why-text {
    margin-inline: var(--row-pad);
  }

  .close {
    margin-left: auto;
  }
}
</style>
