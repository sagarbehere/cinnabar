<script setup lang="ts" generic="V">
// The shared combobox in a popover, opened by a button (ADR 100): the view editor's "+ Add" chip ([PROP-14]) and its
// icon ([UI-21], ADR 228). A press elsewhere only closes it ([UI-50], useDismissOnPressOutside); it sits within what is
// shown, above the keyboard ([UI-88] K1); a pick or Esc closes it.
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import { ref } from 'vue';
import { useShownPadding } from '../logic/keyboard-inset';
import { useDismissOnPressOutside } from '../logic/layer-dismiss';
import type { PickerItem } from '../logic/picker';
import Combobox from './Combobox.vue';

defineProps<{
  /** The combobox's accessible name. */
  label: string;
  placeholder: string;
  items: readonly PickerItem<V>[];
  /** The opening button's class and, when its content isn't text, its accessible name. */
  triggerClass: string;
  triggerLabel?: string | undefined;
  disabled?: boolean | undefined;
}>();
const emit = defineEmits<{ pick: [value: V] }>();
const shown = useShownPadding();
const open = ref(false);
useDismissOnPressOutside(
  () => open.value,
  () => (open.value = false),
);
function pick(value: V) {
  open.value = false;
  emit('pick', value);
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger :class="triggerClass" :aria-label="triggerLabel" :disabled="disabled"><slot /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="popover pk-popover"
        align="start"
        :side-offset="6"
        :collision-padding="shown()"
        prioritize-position
        sticky="always"
      >
        <Combobox :label="label" :placeholder="placeholder" :items="items" @pick="pick" @escape="open = false" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
