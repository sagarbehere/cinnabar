<script setup lang="ts">
// [UI-21] [VIEW-01] ADR 228: the view editor's icon, a button beside the name that opens the icon list *Change icon…*
// opens, the draft's icon ticked so Enter keeps it ([CMD-13]); a pick is the draft's.
import { computed } from 'vue';
import { VIEW_ICON_PICKER, viewIcon, viewIconItems } from '../logic/icons';
import ComboboxPopover from './ComboboxPopover.vue';
import Icon from './Icon.vue';

const props = defineProps<{ icon: string | null }>();
const emit = defineEmits<{ pick: [icon: string] }>();
const items = computed(() => viewIconItems(props.icon, (icon): string => icon));
</script>

<template>
  <ComboboxPopover
    trigger-class="view-icon bare-button"
    :trigger-label="VIEW_ICON_PICKER.title"
    :label="VIEW_ICON_PICKER.title"
    :placeholder="VIEW_ICON_PICKER.placeholder"
    :items="items"
    @pick="(icon: string) => emit('pick', icon)"
    ><Icon :name="viewIcon(icon)" :size="20"
  /></ComboboxPopover>
</template>

<style>
/* the editor's glyph, pressable: its box as before, the view's icon in it (not scoped: the button is the popover's) */
.view-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--view-glyph);
  height: var(--view-glyph);
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  color: var(--ok);
  cursor: pointer;
}
</style>
