<script setup lang="ts">
// [UI-04] View title in the display serif at 38px, a date subtitle, the filter pill, the quick filter ([UI-59]) and view options.
// [UI-24] On the phone, a bar and a line under it (ADR 193): "‹", the view's icon and name, the sync status beside "⋯"
// ([UI-76], B-110: the sidebar's footer, where it is on the desktop, is under the list there), whose menu holds the quick
// filter and view options (D79); under the name, the date and count, or a view's need of repair; no filter pill.
import type { BareCommandId, SyncShown } from '@cinnabar/core';
import type { MenuItem } from '../logic/menu';
import BarBack from './BarBack.vue';
import BarMore from './BarMore.vue';
import CommandButton from './CommandButton.vue';
import FilterPill from './FilterPill.vue';
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';
import ScreenHeader from './ScreenHeader.vue';
import SyncStatus from './SyncStatus.vue';

// `menuOpen` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state (B-69)
withDefaults(defineProps<{
  title: string; icon: IconName; tone?: ViewTone | undefined; filled?: boolean | undefined; subtitle: string; filterSummary: string;
  /** [UI-24] ADR 193: why the view needs repair, when it does: the phone's date line says it, having no pill. */
  problem?: string | undefined;
  /** [UI-49] How many tasks are selected (shown from two up, as a button that opens the pane). */
  selected?: number | undefined;
  /** [UI-59] The quick filter is open. */
  quickOn?: boolean | undefined;
  /** [UI-24] On the phone: "‹" at the top left, back to the views screen (ADR 172), the view's name beside it (ADR 193). */
  back?: boolean | undefined;
  /** [UI-24] [UI-04] The view's "⋯" menu's items (D79, ADR 188): on the phone at the top right, in place of the quick filter's button; on the desktop beside it. */
  menu?: readonly MenuItem[] | undefined;
  /** [UI-87] Whether the store holds the "⋯" menu open (D67): Back closes it. */
  menuOpen?: boolean | undefined;
  /** [UI-85] The selection mode: *Done* in "⋯"'s place (D80). */
  selecting?: boolean | undefined;
  /** [UI-96] With a mouse, *New task* beside the title (ADR 187). */
  newTask?: boolean | undefined;
  /** [UI-76] B-110: the sync status, drawn in the phone's bar (with `back`). */
  sync?: SyncShown | undefined;
}>(), { problem: undefined, tone: undefined, filled: false, selected: undefined, quickOn: false, back: false, menu: undefined, menuOpen: undefined, selecting: false, newTask: false, sync: undefined });
const emit = defineEmits<{ command: [id: BareCommandId]; menu: [open: boolean] }>();
// [UI-61] Each button runs the command its tooltip names (ADR 101); "⋯" is the view's menu (ADR 188).
</script>

<template>
  <div class="view-header">
  <div v-if="back" class="bar">
    <BarBack command="view.showViews" icon />
    <span class="bar-title">
      <span class="glyph" :class="`tone-${tone ?? 'mute'}`"><Icon :name="icon" :size="20" :filled="filled" :stroke="1.5" /></span>
      <h1 class="screen-title bar-name">{{ title }}</h1>
    </span>
    <span class="bar-end">
      <SyncStatus v-if="sync" :sync="sync" class="bar-sync" />
      <CommandButton v-if="selecting" command="selection.done" label="Done" class="bar-button bare-button">Done</CommandButton>
      <BarMore v-else-if="menu" label="View actions" :items="menu" :open="menuOpen" @toggled="(o) => emit('menu', o)" @command="(id) => emit('command', id)" />
    </span>
  </div>
  <p v-if="back" class="phone-line" :class="{ problem }">
    <template v-if="problem">{{ problem }}</template>
    <template v-else>{{ subtitle }}<template v-if="(selected ?? 0) > 1 && !selecting"> · <CommandButton command="detail.open" label="Open details" class="text-button selected">{{ selected }} selected</CommandButton></template></template>
  </p>
  <ScreenHeader v-else :title="title" :icon="icon" :tone="tone" :filled="filled">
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
        <CommandButton command="view.quickFilter" icon class="header-button bare-button press-box" :class="{ on: quickOn }" :aria-pressed="quickOn ? 'true' : 'false'">
          <Icon name="list-filter" :size="17" />
        </CommandButton>
        <!-- [UI-85] D96: in the selection mode "⋯" gives way to Done in the desktop's arrangement too (an iPad, no keys: review F4 of da621b1) -->
        <CommandButton v-if="selecting" command="selection.done" label="Done" class="text-button">Done</CommandButton>
        <BarMore v-else-if="menu" look="header-button header-more press-box" label="View actions" :items="menu" :open="menuOpen" @toggled="(o) => emit('menu', o)" @command="(id) => emit('command', id)" />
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

/* [UI-24] ADR 193: the view's icon and name in the bar, between "‹" and the end; cut short when long */
.bar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.bar-name {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-bar-title); /* the display serif's other parts: .screen-title's */
  line-height: 1.15;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.glyph {
  display: flex;
  flex-shrink: 0;
}

/* [UI-24] the date and count under the name (the bar's "‹" and the gap before the name: the chevron's press area) */
.phone-line {
  margin: 0;
  padding: 0 16px 8px calc(var(--hit-min) + 28px);
  font-size: var(--text-ui);
  color: var(--mute);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.phone-line.problem {
  color: var(--red);
  white-space: normal;
}

.bar-end {
  display: flex;
  align-items: center;
  min-width: 0;
}

.bar-sync {
  font-size: var(--text-hint);
  color: var(--mute);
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
</style>
