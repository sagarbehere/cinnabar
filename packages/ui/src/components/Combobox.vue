<script setup lang="ts">
// The one combobox (R-26, docs/architecture.md §1 "Comboboxes"): a text box over a list, fully operable
// by keyboard ([CMD-13]). Type to narrow, ↑/↓ to move, Enter to pick the highlighted item (the top one
// when nothing is), Esc to leave. Its container (a dialog, a popover) decides where it shows.
import { ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxRoot, ComboboxViewport } from 'reka-ui';
import { PICKER_KEYS } from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { pickerGroups, pickerList, type PickerItem } from '../logic/picker';
import { computed, nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';

const props = withDefaults(
  defineProps<{
    label: string;
    placeholder: string;
    items: readonly PickerItem[];
    /** Items computed from the query (e.g. a parsed date), shown first. */
    extra?: (query: string) => PickerItem[];
    /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]). */
    search?: ((query: string) => PickerItem[]) | undefined;
    /** Keep the text box after a pick, emptied (multi-select). */
    multi?: boolean;
    /** Maximum items shown in each group ([CMD-31]). */
    limit?: number;
  }>(),
  { extra: () => [], search: undefined, multi: false, limit: 50 },
);
const emit = defineEmits<{ pick: [value: string]; escape: [] }>();
const query = defineModel<string>('query', { default: '' });

const shown = computed(() => pickerList(props.items, query.value, { extra: props.extra, search: props.search, limit: props.limit }));
const groups = computed(() => pickerGroups(shown.value));

// Enter always picks the top match: re-highlight the first item whenever the list changes, and
// again a frame later, since under load the items may register after the first attempt.
const root = ref<{ highlightFirstItem?: () => void; highlightedElement?: HTMLElement }>();
const highlightFirst = () => root.value?.highlightFirstItem?.();
watch(shown, () => nextTick(() => {
  highlightFirst();
  requestAnimationFrame(highlightFirst);
}), { immediate: true, flush: 'post' });

const input = ref<{ $el: HTMLInputElement }>();
// Its text box's keys (ADR 102), in the picker's layer: Esc leaves; Enter with nothing highlighted
// (typed faster than the list updated) picks the top match ([CMD-13]), else Reka picks the highlighted.
useFieldKeys('picker', () => input.value?.$el, bindKeys(PICKER_KEYS, {
  close: () => () => emit('escape'),
  pick: () => {
    const top = shown.value[0];
    const highlighted = root.value?.highlightedElement; // may be an item the list no longer shows
    if (!top || top.disabled || (highlighted?.isConnected && highlighted.hasAttribute('data-highlighted'))) return undefined;
    return () => onPick(top.value);
  },
}));

async function onPick(value: unknown) {
  if (typeof value !== 'string' || !value) return;
  emit('pick', value);
  if (!props.multi) return;
  query.value = '';
  // A click leaves focus on the option, where the combobox swallows Esc: go back to the text box.
  await nextTick();
  input.value?.$el.focus();
}
defineExpose({ pick: onPick });
</script>

<template>
  <ComboboxRoot ref="root" :open="true" :ignore-filter="true" :reset-search-term-on-select="false" :model-value="null" @update:model-value="onPick">
    <div class="pk-input-row">
      <Icon name="search" :size="15" />
      <!-- The combobox swallows Escape (it would close its list), so the container is told here. -->
      <ComboboxInput
        ref="input"
        v-model="query"
        class="pk-input"
        :placeholder="placeholder"
        auto-focus
        :aria-label="label"
      />
    </div>
    <ComboboxContent class="pk-content" :dismissable="false">
      <ComboboxViewport class="pk-viewport">
        <ComboboxEmpty class="pk-empty">No matches</ComboboxEmpty>
        <ComboboxGroup v-for="g in groups" :key="g.name">
          <ComboboxLabel v-if="g.name" class="pk-group">{{ g.name }}</ComboboxLabel>
          <ComboboxItem v-for="item in g.items" :key="item.value" :value="item.value" :disabled="item.disabled === true" class="pk-item" :class="{ disabled: item.disabled }">
            <span class="pk-check" :class="{ on: item.checked }"><Icon v-if="item.checked" name="tick" :size="12" :stroke="3" /></span>
            <span class="pk-label">{{ item.label }}</span>
            <span v-if="item.hint" class="pk-hint">{{ item.hint }}</span>
          </ComboboxItem>
        </ComboboxGroup>
      </ComboboxViewport>
    </ComboboxContent>
    <!-- Inside the root: the open combobox hides everything outside it from screen readers. -->
    <slot />
  </ComboboxRoot>
</template>

<style>
/* A combobox in a popover (the view editor's "+ Add", ADR 100): the popover's frame. */
.pk-popover {
  width: 280px;
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  overflow: hidden;
  z-index: var(--layer-popover);
}

/* Not scoped: a picker's combobox is teleported to <body> with its dialog or popover. Classes are prefixed pk-. */
.pk-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px;
  border-bottom: 1px solid var(--line);
  color: var(--mute);
}

.pk-input {
  flex: 1;
  height: 48px;
  border: 0;
  outline: none;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-body);
}

.pk-viewport {
  max-height: 52vh;
  overflow-y: auto;
  padding: 6px;
}

.pk-group {
  padding: 10px 10px 4px;
  font-size: var(--text-label);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.pk-item {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  font-size: var(--text-ui);
  cursor: pointer;
}

.pk-item[data-highlighted] {
  background: var(--row-sel);
}

.pk-item.disabled {
  color: var(--red);
  cursor: default;
}

.pk-check {
  width: 14px;
  display: flex;
  color: var(--acc);
}

.pk-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pk-hint {
  font-size: var(--text-hint);
  color: var(--mute);
}

.pk-empty {
  padding: 16px 10px;
  color: var(--mute);
  font-size: var(--text-ui);
}
</style>
