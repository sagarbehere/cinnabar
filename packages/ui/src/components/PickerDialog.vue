<script setup lang="ts">
// A keyboard-first picker ([CMD-13]): the shared combobox in a modal dialog. Esc closes it. The date,
// tag, move and property pickers and the command palette use it.
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, VisuallyHidden } from 'reka-ui';
import { isIsoDate } from '@cinnabar/filter';
import type { PickerItem } from '../logic/picker';
import { computed, ref, watch } from 'vue';
import Combobox from './Combobox.vue';
import DatePicker from './DatePicker.vue';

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
// The date typed in the box, if it parses: the calendar shows it.
const suggested = computed(() => (query.value.trim() ? (props.extra(query.value).find((i) => isIsoDate(i.value))?.value ?? null) : null));

function onPick(value: string) {
  emit('pick', value);
  if (!props.multi) open.value = false;
}
const combobox = ref<{ pick: (value: unknown) => void }>();
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="pk-overlay" />
      <DialogContent class="pk-dialog" :aria-describedby="undefined">
        <VisuallyHidden><DialogTitle>{{ title }}</DialogTitle><DialogDescription>{{ placeholder }}</DialogDescription></VisuallyHidden>
        <Combobox
          ref="combobox"
          v-model:query="query"
          :label="title"
          :placeholder="placeholder"
          :items="items"
          :extra="extra"
          :search="search"
          :multi="multi"
          :limit="limit"
          @pick="onPick"
          @escape="open = false"
        >
          <DatePicker
            v-if="calendar"
            :value="calendar.value"
            :today="calendar.today"
            :week-start="calendar.weekStart"
            :suggested="suggested"
            @pick="(v: string) => combobox?.pick(v)"
          />
        </Combobox>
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
  z-index: var(--layer-overlay);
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
  border-radius: var(--radius-box);
  box-shadow: var(--shadow-dialog);
  z-index: var(--layer-dialog);
  overflow: hidden;
}
</style>
