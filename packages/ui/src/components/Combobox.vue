<script setup lang="ts" generic="V">
// The one combobox (R-26, docs/owners.md "Comboboxes"): a text box over a list, fully operable
// by keyboard ([CMD-13]). Type to narrow, ↑/↓ to move, Enter to pick the highlighted item (the one it opened on
// when nothing is: a single-pick list's current value, else the top), Esc to leave. Its container (a dialog, a popover) decides where it shows.
import {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxRoot,
} from 'reka-ui';
import { PICKER_KEYS } from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { VIEW_ICON_SIZE } from '../logic/icons';
import { itemKey, openingItem, pickerGroups, pickerList, type PickerItem } from '../logic/picker';
import { computed, nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';

const props = withDefaults(
  defineProps<{
    label: string;
    placeholder: string;
    items: readonly PickerItem<V>[];
    /** Items computed from the query (e.g. a parsed date), shown first. */
    extra?: (query: string) => PickerItem<V>[];
    /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]). */
    search?: ((query: string) => PickerItem<V>[]) | undefined;
    /** Keep the text box after a pick, emptied (multi-select). */
    multi?: boolean;
    /** Maximum items shown in each group ([CMD-31]). */
    limit?: number;
    /** [UI-88] D87: the items are still loading: Enter waits for them, then picks the item the list starts on. */
    loading?: boolean;
    /** [UI-88] Its field takes the focus as it opens; [UI-121] not a phone's date picker under a finger, whose sheet does. */
    focusOnOpen?: boolean;
  }>(),
  { extra: () => [], search: undefined, multi: false, limit: 50, loading: false, focusOnOpen: true },
);
/** R-161: `pick` hands back what the chosen item picks, as it was made. */
const emit = defineEmits<{ pick: [value: V]; escape: [] }>();
const query = defineModel<string>('query', { default: '' });

const shown = computed(() =>
  pickerList(props.items, query.value, { extra: props.extra, search: props.search, limit: props.limit }),
);
const groups = computed(() => pickerGroups(shown.value));

// [CMD-13] Enter picks the item the list starts on (a single-pick list's current value as it opens, else the top
// match): highlight it whenever the list changes, and again a frame later, since under load the items may register
// after the first attempt. B-135: not when the highlight moved since (a ↓ pressed within that frame): Reka says each
// move (`highlight`), ours included, so a second one after ours is the person's.
const root = ref<{
  highlightFirstItem?: () => void;
  highlightItem?: (value: string) => void;
  highlightedElement?: HTMLElement;
}>();
const startKey = () => openingItem(shown.value, query.value, props.multi);
/** The item Enter takes when nothing is highlighted: the one the list starts on. */
const startRow = () => {
  const key = startKey();
  return (key === undefined ? undefined : shown.value.find((i) => itemKey(i) === key)) ?? shown.value[0];
};
const highlightStart = () => {
  const key = startKey();
  if (key === undefined) root.value?.highlightFirstItem?.();
  else root.value?.highlightItem?.(key);
};
let highlights = 0;
watch(
  shown,
  () =>
    nextTick(() => {
      highlightStart();
      const before = highlights; // after ours: a move after it is the person's
      requestAnimationFrame(() => {
        if (highlights - before < 2) highlightStart();
      });
    }),
  { immediate: true, flush: 'post' },
);

const input = ref<{ $el: HTMLInputElement }>();
// Its text box's keys (ADR 102), in the picker's layer: Esc leaves; Enter with nothing highlighted
// (typed faster than the list updated) picks the item the list starts on ([CMD-13]), else Reka picks the highlighted.
useFieldKeys(
  'picker',
  () => input.value?.$el,
  bindKeys(PICKER_KEYS, {
    close: () => () => emit('escape'),
    pick: () => {
      if (props.loading) return () => void (enterHeld = true); // D87: the start item once the list is in, not a command before it
      const start = startRow();
      const highlighted = root.value?.highlightedElement; // may be an item the list no longer shows
      if (!start || !('pick' in start) || (highlighted?.isConnected && highlighted.hasAttribute('data-highlighted')))
        return undefined;
      return () => choose(start.pick);
    },
  }),
);

/** [UI-88] D87: a return pressed while the items loaded picks the item the loaded list starts on. */
let enterHeld = false;
watch(
  () => props.loading,
  async (loading) => {
    if (loading || !enterHeld) return;
    enterHeld = false;
    await nextTick(); // `shown` from the items loaded
    const start = startRow();
    if (start && 'pick' in start) await choose(start.pick);
  },
);

/** Reka's selection: an item's key, back to the item it is (a note has none to pick). */
function onSelect(key: unknown) {
  const item = shown.value.find((i) => itemKey(i) === key);
  if (item && 'pick' in item) return choose(item.pick);
}
async function choose(value: V) {
  emit('pick', value);
  if (!props.multi) return;
  query.value = '';
  // A click leaves focus on the option, where the combobox swallows Esc: go back to the text box.
  await nextTick();
  input.value?.$el.focus();
}
defineExpose({ pick: choose });
</script>

<template>
  <!-- Its field is ours to empty (a multi-pick's `choose`): Reka's reset a moment after a pick would wipe the line a held pick keeps ([CMD-57]). -->
  <ComboboxRoot
    ref="root"
    class="pk-root"
    :open="true"
    :ignore-filter="true"
    :reset-search-term-on-select="false"
    :reset-search-term-on-blur="false"
    :model-value="null"
    @update:model-value="onSelect"
    @highlight="highlights++"
  >
    <!-- Above the field, inside the root for the same reason as the default slot below: a picker's toasts ([UI-88]) -->
    <slot name="before" />
    <div class="pk-input-row">
      <Icon name="search" size="s" />
      <!-- The combobox swallows Escape (it would close its list), so the container is told here. -->
      <ComboboxInput
        ref="input"
        v-model="query"
        class="pk-input"
        :placeholder="placeholder"
        :auto-focus="focusOnOpen"
        :aria-label="label"
      />
      <!-- At the field's end ([UI-121] the date picker's calendar icon): inside the root, as the open combobox hides
           everything outside it from screen readers. -->
      <slot name="field-end" />
    </div>
    <!-- Under the field, over the list: what the typed text reads as ([UI-102]'s repeat picker). -->
    <slot name="after-field" :query="query" />
    <ComboboxContent class="pk-content" :dismissable="false">
      <!-- Not reka's own viewport part: it adds a style element, which the policy refuses ([SYNC-18], [SYNC-22]; signature reka-style-element); its look is .pk-viewport's. -->
      <div class="pk-viewport" role="presentation">
        <ComboboxEmpty class="pk-empty">No matches</ComboboxEmpty>
        <ComboboxGroup v-for="g in groups" :key="g.name">
          <ComboboxLabel v-if="g.name" class="pk-group section-label">{{ g.name }}</ComboboxLabel>
          <ComboboxItem
            v-for="item in g.items"
            :key="itemKey(item)"
            :value="itemKey(item)"
            :disabled="!('pick' in item)"
            class="pk-item list-item"
            :class="{ disabled: !('pick' in item) }"
          >
            <span class="pk-check" :class="{ on: 'pick' in item && item.checked }"
              ><Icon v-if="'pick' in item && item.checked" name="tick" size="xs" :stroke="3"
            /></span>
            <Icon v-if="item.icon" :name="item.icon" :size="VIEW_ICON_SIZE" class="pk-icon tone-mute" />
            <span class="pk-label">{{ item.label }}</span>
            <span v-if="item.hint" class="list-hint">{{ item.hint }}</span>
          </ComboboxItem>
        </ComboboxGroup>
      </div>
    </ComboboxContent>
    <!-- Inside the root: the open combobox hides everything outside it from screen readers. -->
    <slot />
  </ComboboxRoot>
</template>

<style>
/* A combobox in a popover (ComboboxPopover.vue: the view editor's "+ Add" and its icon, ADR 100, 228): the shared .popover with its own width, and
   no padding, since the combobox fills it (both classes, so it wins whatever order the sheets load in). */
.popover.pk-popover {
  display: flex; /* [UI-88] K1: its combobox shrinks to the room Reka leaves it within what is shown, the list scrolling */
  flex-direction: column;
  width: var(--combobox-w);
  max-height: var(--shown-h); /* what is shown: it moves within it (`prioritize-position`, `sticky`) */
  padding: 0;
  overflow: hidden;
}

/* Not scoped: a picker's combobox is teleported to <body> with its dialog or popover. Classes are prefixed pk-. */
.pk-input-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--line);
  color: var(--mute);
}

.pk-input {
  flex: 1;
  height: var(--combobox-input-h);
  border: 0;
  outline: none;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-field);
}

/* [UI-88] The list takes what room the picker's sheet has left, so with the keyboard up the list scrolls and the field stays. */
.pk-root,
.pk-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.pk-viewport {
  min-height: 0;
  position: relative;
  max-height: 52vh;
  overflow-y: auto;
  padding: var(--space-1);
  scrollbar-width: none; /* as reka's viewport drew it: the list scrolls, with no bar */
  -webkit-overflow-scrolling: touch;
}

.pk-viewport::-webkit-scrollbar {
  display: none;
}

.pk-group {
  padding: var(--space-2) var(--space-2) var(--space-1);
}

.pk-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--combobox-item-h);
  padding: 0 var(--space-2);
  font-size: var(--text-ui);
  cursor: pointer;
}

.pk-item.disabled {
  color: var(--red);
  cursor: default;
}

.pk-check {
  width: var(--combobox-check);
  display: flex;
  color: var(--acc);
}

/* [VIEW-01] a view's icon before its name, drawn as the sidebar draws it */
.pk-icon {
  flex: none;
}

.pk-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pk-empty {
  padding: var(--space-4) var(--space-2);
  color: var(--mute);
  font-size: var(--text-ui);
}
</style>
