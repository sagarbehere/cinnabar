<script setup lang="ts">
// [UI-04] View title in the display serif at 38px, a date subtitle, the filter pill, the quick filter ([UI-59]) and view options.
// [UI-24] On the phone, a bar: "‹ Views" and "⋯", whose menu holds the quick filter and view options (D79).
import type { BareCommandId } from '@cinnabar/core';
import type { MenuItem } from '../logic/menu';
import BarBack from './BarBack.vue';
import BarMore from './BarMore.vue';
import CommandButton from './CommandButton.vue';
import FilterPill from './FilterPill.vue';
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';
import ScreenHeader from './ScreenHeader.vue';

// `menuOpen` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state (B-69)
withDefaults(defineProps<{
  title: string; icon: IconName; tone?: ViewTone | undefined; filled?: boolean | undefined; subtitle: string; filterSummary: string;
  /** [UI-49] How many tasks are selected (shown from two up, as a button that opens the pane). */
  selected?: number | undefined;
  /** [UI-59] The quick filter is open. */
  quickOn?: boolean | undefined;
  /** [UI-24] On the phone: "‹ Views" at the top left, back to the views screen (ADR 172). */
  back?: boolean | undefined;
  /** [UI-24] [UI-04] The view's "⋯" menu's items (D79, ADR 188): on the phone at the top right, in place of the quick filter's button; on the desktop beside it. */
  menu?: readonly MenuItem[] | undefined;
  /** [UI-87] Whether the store holds the "⋯" menu open (D67): Back closes it. */
  menuOpen?: boolean | undefined;
  /** [UI-85] The selection mode: *Done* in "⋯"'s place (D80). */
  selecting?: boolean | undefined;
  /** [UI-96] With a mouse, *New task* beside the title (ADR 187). */
  newTask?: boolean | undefined;
}>(), { tone: undefined, filled: false, selected: undefined, quickOn: false, back: false, menu: undefined, menuOpen: undefined, selecting: false, newTask: false });
const emit = defineEmits<{ command: [id: BareCommandId]; menu: [open: boolean] }>();
// [UI-61] Each button runs the command its tooltip names (ADR 101); "⋯" is the view's menu (ADR 188).
</script>

<template>
  <div class="view-header">
  <div v-if="back" class="bar">
    <BarBack command="view.showViews">Views</BarBack>
    <CommandButton v-if="selecting" command="selection.done" label="Done" class="bar-button bare-button">Done</CommandButton>
    <BarMore v-else-if="menu" label="View actions" :items="menu" :open="menuOpen" @toggled="(o) => emit('menu', o)" @command="(id) => emit('command', id)" />
  </div>
  <ScreenHeader :title="title" :icon="icon" :tone="tone" :filled="filled">
    <!-- [UI-96] ADR 187: beside the title, so the actions' width, and where they wrap, stay as they were -->
    <template #beside-title>
      <CommandButton v-if="newTask" v-slot="{ label }" command="task.new" class="new-task bare-button press-box"><Icon name="plus" :size="15" />{{ label }}</CommandButton>
    </template>
    <template #subtitle>
      {{ subtitle }}<template v-if="(selected ?? 0) > 1 && !selecting"> · <CommandButton command="detail.open" label="Open details" class="text-button selected">{{ selected }} selected</CommandButton></template>
    </template>
    <!-- When the list is narrow, these wrap onto their own line under the title ([UI-04]). -->
    <template #actions>
      <FilterPill :summary="filterSummary" />
      <template v-if="!(back && menu)">
        <CommandButton command="view.quickFilter" icon class="options bare-button press-box" :class="{ on: quickOn }" :aria-pressed="quickOn ? 'true' : 'false'">
          <Icon name="list-filter" :size="17" />
        </CommandButton>
        <!-- [UI-85] D96: in the selection mode "⋯" gives way to Done in the desktop's arrangement too (an iPad, no keys: review F4 of da621b1) -->
        <CommandButton v-if="selecting" command="selection.done" label="Done" class="text-button options-more">Done</CommandButton>
        <span v-else-if="menu" class="options-more"><BarMore label="View actions" :items="menu" :open="menuOpen" @toggled="(o) => emit('menu', o)" @command="(id) => emit('command', id)" /></span>
      </template>
    </template>
  </ScreenHeader>
  </div>
</template>

<style scoped>
.view-header {
  display: contents; /* the header's parts stay the list column's own */
}

.bar {
  display: flex;
  justify-content: space-between;
}

.options {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-control);
}

.new-task {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  height: var(--control-h-small);
  padding: 0 8px;
  border-radius: var(--radius-control);
  color: var(--acc);
  font-size: var(--text-ui);
  white-space: nowrap;
}

.options-more :deep(.bar-button) {
  /* [UI-04] ADR 188: on the desktop, sized and coloured as the quick filter's button beside it, not the phone bar's;
     a finger's press under a finger (`--press-min`, [UI-32]) */
  min-width: var(--press-min);
  min-height: var(--press-min);
  padding: 0;
  width: var(--control-h-small); /* square, as the quick filter's 30px */
  color: inherit;
  height: var(--control-h-small);
  border-radius: var(--radius-control);
}

.options.on {
  color: var(--acc);
}
</style>
