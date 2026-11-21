<script setup lang="ts">
// [UI-97] ADR 198: a view editor's value box (a Builder condition's, a drop or add rule's). A text box like any other;
// for tags or a select's options it offers what matches the item being typed. Nothing is highlighted until ↓ or ↑
// moves into the list or the pointer is over it, so Enter and Tab keep what was typed (a new tag stays as typed).
import { VALUE_BOX_KEYS, type ValueBox } from '@cinnabar/core';
import type { SchemaContext } from '@cinnabar/filter';
import { computed, nextTick, ref, useId } from 'vue';
import { completionItemId, useCompletionList, valueBoxCompletionAt } from '../logic/completion-list';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { usePressOutside } from '../logic/press-outside';
import CompletionList from './CompletionList.vue';

// The parent's class and attributes go to the text box: the list beside it makes two roots, which Vue gives none.
defineOptions({ inheritAttrs: false });
const props = defineProps<{
  modelValue: string;
  box: ValueBox;
  schema: SchemaContext;
  tags: readonly string[];
  label: string;
  placeholder?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [text: string] }>();

const uid = useId();
const input = ref<HTMLInputElement | null>(null);
const caret = ref(-1); // -1: no caret here (not focused, or a selection)
const dismissed = ref(false);

const completion = computed(() =>
  caret.value < 0 || dismissed.value
    ? null
    : valueBoxCompletionAt(props.box, props.modelValue, caret.value, { schema: props.schema, tags: props.tags }),
);

function syncCaret() {
  const el = input.value;
  caret.value =
    el && document.activeElement === el && el.selectionStart === el.selectionEnd ? (el.selectionStart ?? 0) : -1;
}
async function onInput(e: Event) {
  dismissed.value = false;
  emit('update:modelValue', (e.target as HTMLInputElement).value);
  await nextTick();
  syncCaret();
}

const {
  active,
  list,
  position,
  move,
  highlighted,
  take: choose,
} = useCompletionList({
  listId: `${uid}-list`,
  completion: () => completion.value,
  input: () => input.value,
  text: () => props.modelValue,
  anchor: () => {
    const box = input.value?.getBoundingClientRect(); // under the box, at its left edge
    return box ? { left: box.left, row: box } : null;
  },
  startAt: -1, // nothing highlighted until ↓ or ↑, so Enter and Tab keep what was typed
  write: (text) => emit('update:modelValue', text),
  taken: () => (dismissed.value = true), // the list closes until the text changes again
  syncCaret,
});
/**
 * R-371: a press outside the list and its box closes the list, as a blur does (iOS moves no focus at a tap on empty
 * space, so no blur comes): the caret is read again at a click, a tap or a key in the box, which opens it again.
 */
usePressOutside(
  () => completion.value !== null,
  (el) => el === input.value,
  () => (caret.value = -1),
);

const take = () => {
  const item = highlighted();
  return item ? () => choose(item) : undefined; // none highlighted: the box's own Enter or Tab
};
const whileOpen = (run: () => unknown) => () => (completion.value ? run : undefined);
useFieldKeys(
  'entry-field',
  () => input.value,
  bindKeys(VALUE_BOX_KEYS, {
    next: whileOpen(() => move(1)),
    previous: whileOpen(() => move(-1)),
    take,
    takeTab: take,
    close: whileOpen(() => (dismissed.value = true)),
  }),
);
</script>

<template>
  <input
    v-bind="$attrs"
    ref="input"
    :value="modelValue"
    class="form-control"
    :aria-label="label"
    :placeholder="placeholder"
    role="combobox"
    aria-autocomplete="list"
    :aria-expanded="completion ? 'true' : 'false'"
    :aria-controls="completion ? `${uid}-list` : undefined"
    :aria-activedescendant="completion && active >= 0 ? completionItemId(`${uid}-list`, active) : undefined"
    autocomplete="off"
    spellcheck="false"
    @input="onInput"
    @focus="syncCaret"
    @blur="caret = -1"
    @keyup="syncCaret"
    @click="syncCaret"
    @select="syncCaret"
  />
  <CompletionList
    v-if="completion"
    ref="list"
    :id="`${uid}-list`"
    :label="label"
    :items="completion.items"
    :active="active"
    :position="position"
    @hover="(i) => (active = i)"
    @choose="choose"
  />
</template>
