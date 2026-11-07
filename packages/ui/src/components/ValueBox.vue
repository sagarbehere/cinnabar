<script setup lang="ts">
// [UI-97] ADR 198: a view editor's value box (a Builder condition's, a drop or add rule's). A text box like any other;
// for tags or a select's options it offers what matches the item being typed. Nothing is highlighted until ↓ or ↑
// moves into the list or the pointer is over it, so Enter and Tab keep what was typed (a new tag stays as typed).
import { VALUE_BOX_KEYS, type ValueBox } from '@cinnabar/core';
import type { SchemaContext } from '@cinnabar/filter';
import { computed, nextTick, ref, useId, watch } from 'vue';
import { followShown, shownFrom, useShownPadding } from '../logic/keyboard-inset';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { LIST_MAX_HEIGHT, listPlacement } from '../logic/list-placement';
import { completionItemId, valueBoxCompletionAt, type CompletionRow } from '../logic/quick-entry';
import CompletionList from './CompletionList.vue';

// The parent's class and attributes go to the text box: the list beside it makes two roots, which Vue gives none.
defineOptions({ inheritAttrs: false });
const props = defineProps<{ modelValue: string; box: ValueBox; schema: SchemaContext; tags: readonly string[]; label: string; placeholder?: string }>();
const emit = defineEmits<{ 'update:modelValue': [text: string] }>();

const uid = useId();
const input = ref<HTMLInputElement | null>(null);
const caret = ref(-1); // -1: no caret here (not focused, or a selection)
const dismissed = ref(false);
const active = ref(-1);

const completion = computed(() =>
  caret.value < 0 || dismissed.value ? null : valueBoxCompletionAt(props.box, props.modelValue, caret.value, { schema: props.schema, tags: props.tags }));
watch(() => completion.value?.items.map((i) => i.id).join('|'), () => (active.value = -1));

const list = ref<{ el: HTMLElement | null } | null>(null);
const listPos = ref({ left: 0, top: 0, maxHeight: LIST_MAX_HEIGHT });
const moved = ref(0);
const shown = useShownPadding(); // [UI-88] what is shown, below the top inset and above the keyboard
watch(() => completion.value !== null, (open, _, onCleanup) => {
  if (!open) return;
  const ignore = (target: EventTarget | null) => !!list.value?.el?.contains(target as Node); // the list's own scroll
  onCleanup(followShown(window.visualViewport, () => moved.value++, { win: window, ignore }));
}, { immediate: true });
/** Under the box, at its left edge; above it when there's more room there (`listPlacement`). */
watch([completion, moved, shown], async () => {
  if (!completion.value) return;
  await nextTick();
  const box = input.value?.getBoundingClientRect();
  if (!box) return;
  listPos.value = listPlacement({ anchorLeft: box.left, row: box, viewport: shownFrom(shown(), document.documentElement), contentHeight: list.value?.el?.scrollHeight });
}, { flush: 'post' });

function syncCaret() {
  const el = input.value;
  caret.value = el && document.activeElement === el && el.selectionStart === el.selectionEnd ? (el.selectionStart ?? 0) : -1;
}
async function onInput(e: Event) {
  dismissed.value = false;
  emit('update:modelValue', (e.target as HTMLInputElement).value);
  await nextTick();
  syncCaret();
}

async function choose(item: CompletionRow) {
  const c = completion.value;
  if (!c) return;
  const text = props.modelValue;
  const at = c.start + item.insert.length;
  emit('update:modelValue', text.slice(0, c.start) + item.insert + text.slice(c.end));
  dismissed.value = true; // taken: the list closes until the text changes again
  await nextTick();
  input.value?.focus(); // a click may have taken it
  input.value?.setSelectionRange(at, at);
  syncCaret();
}

/** The highlighted item kept in sight as ↓ or ↑ moves it; never as the pointer moves it, under the pointer already (R-346). */
const reveals = ref(0);
watch(reveals, async () => {
  await nextTick();
  document.getElementById(completionItemId(`${uid}-list`, active.value))?.scrollIntoView({ block: 'nearest' });
});
const move = (by: number) => {
  const n = completion.value?.items.length ?? 0;
  active.value = active.value < 0 ? (by > 0 ? 0 : n - 1) : (active.value + by + n) % n;
  reveals.value++;
};
const highlighted = () => (active.value >= 0 ? completion.value?.items[active.value] : undefined);
const take = () => {
  const item = highlighted();
  return item ? () => choose(item) : undefined; // none highlighted: the box's own Enter or Tab
};
const whileOpen = (run: () => unknown) => () => (completion.value ? run : undefined);
useFieldKeys('entry-field', () => input.value, bindKeys(VALUE_BOX_KEYS, {
  next: whileOpen(() => move(1)),
  previous: whileOpen(() => move(-1)),
  take,
  takeTab: take,
  close: whileOpen(() => (dismissed.value = true)),
}));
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
    :position="listPos"
    @hover="(i) => (active = i)"
    @choose="choose"
  />
</template>
