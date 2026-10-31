<script setup lang="ts">
// A keyboard-first picker ([CMD-13]): the shared combobox in a modal dialog. Esc closes it. The date,
// tag, move and property pickers and the command palette use it.
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import type { PickerItem, PickValue } from '../logic/picker';
import { useToastHost } from '../logic/toast-host';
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
    /** [UI-88] The phone's arrangement: a picker kept open hosts the toasts there; on the desktop they draw below it ([UI-72]). */
    phone?: boolean;
    /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
    limit?: number;
    /** Text the input starts with (e.g. the current filter). */
    initialQuery?: string;
    /** [UI-47] A date picker: show a month calendar under the list. Item values are `YYYY-MM-DD`. */
    calendar?: { value: string | null; today: string; weekStart: number } | undefined;
    /** [UI-88] D87: its lists are still loading (it is drawn first): a return waits for them. */
    loading?: boolean;
  }>(),
  { extra: () => [], search: undefined, multi: false, phone: false, limit: 50, initialQuery: '', calendar: undefined, loading: false },
);
const emit = defineEmits<{ pick: [value: PickValue]; close: [] }>();

const query = ref(props.initialQuery);
const open = ref(true);
watch(open, (o) => {
  if (!o) emit('close');
});
// The date typed in the box, if it parses: the calendar shows it.
const dateOf = (i: PickerItem) => ('pick' in i && i.pick.kind === 'date' ? i.pick.date : null);
const suggested = computed(() => (query.value.trim() ? (props.extra(query.value).map(dateOf).find((d) => d !== null) ?? null) : null));

function onPick(value: PickValue) {
  emit('pick', value);
  if (!props.multi) open.value = false;
}
const combobox = ref<{ pick: (value: PickValue) => void }>();
/** [UI-88] D76: on the phone a picker that stays open after a pick hosts the toasts its picks make. */
const toasts = ref<HTMLElement>();
useToastHost(() => toasts.value, () => props.multi && props.phone);
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent class="pk-dialog modal-dialog" :aria-describedby="undefined">
        <DialogTitle class="visually-hidden">{{ title }}</DialogTitle><DialogDescription class="visually-hidden">{{ placeholder }}</DialogDescription>
        <Combobox
          ref="combobox"
          v-model:query="query"
          :label="title"
          :placeholder="placeholder"
          :loading="loading"
          :items="items"
          :extra="extra"
          :search="search"
          :multi="multi"
          :limit="limit"
          @pick="onPick"
          @escape="open = false"
        >
          <template #before><div ref="toasts" class="pk-toasts" /></template>
          <DatePicker
            v-if="calendar"
            :value="calendar.value"
            :today="calendar.today"
            :week-start="calendar.weekStart"
            :suggested="suggested"
            @pick="(v: string) => combobox?.pick({ kind: 'date', date: v })"
          />
        </Combobox>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* Not scoped: the dialog is teleported to <body>, outside this component. Classes are prefixed pk-. */

.pk-toasts:has(.toast) {
  padding: 10px 10px 0;
}

.pk-dialog {
  --dialog-top: 14vh;
  --dialog-w: var(--picker-w);
  --dialog-pad: 0px; /* a length: the sheet adds the insets to it */

  display: flex; /* [UI-88] its combobox shrinks to the sheet's room (Combobox.vue) */
  flex-direction: column;
  overflow: hidden;
}
</style>
