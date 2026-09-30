<script setup lang="ts">
// A keyboard-first picker ([CMD-13]): a modal combobox. Type to filter, ↑/↓ to move, Enter to
// pick, Esc to close. The date, tag, move and property pickers and the command palette use it.
import {
  ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxRoot, ComboboxViewport,
  DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, VisuallyHidden,
} from 'reka-ui';
import { computed, nextTick, ref, watch } from 'vue';
import DatePicker from './DatePicker.vue';
import Icon from './Icon.vue';

export interface PickerItem {
  value: string;
  label: string;
  /** Right-aligned hint, e.g. a shortcut or a date. */
  hint?: string;
  group?: string;
  /** Shown checked (for multi-pick lists such as tags). */
  checked?: boolean;
  /** [CMD-31] Shown only once something is typed that it matches (the palette's views and tasks). */
  searchOnly?: boolean;
  /** Shown but can't be picked (e.g. why the typed text can't be a tag, [CMD-34]). */
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    title: string;
    placeholder: string;
    items: readonly PickerItem[];
    /** Items computed from the query (e.g. a parsed date), shown first. */
    extra?: (query: string) => PickerItem[];
    /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]: the tag picker ranks its own). */
    search?: ((query: string) => PickerItem[]) | undefined;
    /** Keep the picker open after a pick (multi-select). */
    multi?: boolean;
    /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
    limit?: number;
    /** Text the input starts with (e.g. the current filter). */
    initialQuery?: string;
    /** [UI-47] A date picker: show a month calendar under the list. Item values are `YYYY-MM-DD`. */
    calendar?: { value: string | null; today: string; weekStart: number } | undefined;
  }>(),
  { extra: () => [], search: undefined, multi: false, limit: 50, initialQuery: '', calendar: undefined },
);
const emit = defineEmits<{ pick: [value: string]; close: [] }>();

const query = ref(props.initialQuery);
const open = ref(true);
watch(open, (o) => {
  if (!o) emit('close');
});

const normalize = (s: string) => s.toLowerCase();
const shown = computed(() => {
  if (props.search) return props.search(query.value).slice(0, props.limit);
  const q = normalize(query.value.trim());
  const matches = q ? props.items.filter((i) => normalize(i.label).includes(q) || normalize(i.hint ?? '').includes(q)) : props.items.filter((i) => !i.searchOnly);
  const perGroup = new Map<string, number>();
  return [...props.extra(query.value), ...matches].filter((i) => {
    const n = (perGroup.get(i.group ?? '') ?? 0) + 1;
    perGroup.set(i.group ?? '', n);
    return n <= props.limit;
  });
});
// The date typed in the box, if it parses: the calendar shows it.
const suggested = computed(() => (query.value.trim() ? (props.extra(query.value).find((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.value))?.value ?? null) : null));
const groups = computed(() => {
  const out: { name: string; items: PickerItem[] }[] = [];
  for (const item of shown.value) {
    const name = item.group ?? '';
    const g = out.find((x) => x.name === name);
    if (g) g.items.push(item);
    else out.push({ name, items: [item] });
  }
  return out;
});

// Enter always picks the top match: re-highlight the first item whenever the list changes, and
// again a frame later, since under load the items may register after the first attempt.
const root = ref<{ highlightFirstItem?: () => void }>();
const highlightFirst = () => root.value?.highlightFirstItem?.();
watch(shown, () => nextTick(() => {
  highlightFirst();
  requestAnimationFrame(highlightFirst);
}), { immediate: true, flush: 'post' });

/** [CMD-13] Enter with nothing highlighted (typed faster than the list updated) picks the top match. */
function onEnter(e: KeyboardEvent) {
  const dialog = (e.target as HTMLElement).closest('.pk-dialog');
  const top = shown.value[0];
  if (!top || top.disabled || dialog?.querySelector('.pk-item[data-highlighted]')) return;
  e.preventDefault();
  onPick(top.value);
}

const onPick = (value: unknown) => {
  if (typeof value !== 'string' || !value) return;
  emit('pick', value);
  if (!props.multi) {
    open.value = false;
    return;
  }
  query.value = '';
  // A click leaves focus on the option, where the combobox swallows Esc: go back to the text box.
  void nextTick(() => document.querySelector<HTMLInputElement>('.pk-dialog .pk-input')?.focus());
};
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="pk-overlay" />
      <DialogContent class="pk-dialog" :aria-describedby="undefined">
        <VisuallyHidden><DialogTitle>{{ title }}</DialogTitle><DialogDescription>{{ placeholder }}</DialogDescription></VisuallyHidden>
        <ComboboxRoot ref="root" :open="true" :ignore-filter="true" :reset-search-term-on-select="false" :model-value="null" @update:model-value="onPick">
          <div class="pk-input-row">
            <Icon name="search" :size="15" />
            <!-- The combobox swallows Escape (it would close its list), so close the picker here. -->
            <ComboboxInput
              v-model="query"
              class="pk-input"
              :placeholder="placeholder"
              auto-focus
              :aria-label="title"
              @keydown.escape.prevent.stop="open = false"
              @keydown.enter="onEnter"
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
          <DatePicker
            v-if="calendar"
            :value="calendar.value"
            :today="calendar.today"
            :week-start="calendar.weekStart"
            :suggested="suggested"
            @pick="onPick"
          />
        </ComboboxRoot>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* Not scoped: the dialog is teleported to <body>, outside this component. Classes are prefixed pk-. */
.pk-overlay {
  position: fixed;
  inset: 0;
  background: var(--ink);
  opacity: 0.18;
  z-index: 40;
}

.pk-dialog {
  position: fixed;
  top: 14vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(560px, 92vw);
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 16px 48px var(--line);
  z-index: 41;
  overflow: hidden;
}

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
  font-size: 15px;
}

.pk-viewport {
  max-height: 52vh;
  overflow-y: auto;
  padding: 6px;
}

.pk-group {
  padding: 10px 10px 4px;
  font-size: 11px;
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
  font-size: 14px;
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
  font-size: 12px;
  color: var(--mute);
}

.pk-empty {
  padding: 16px 10px;
  color: var(--mute);
  font-size: 14px;
}
</style>
