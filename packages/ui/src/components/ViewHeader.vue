<script setup lang="ts">
// [UI-04] View title in the display serif as the Large Title ([UI-118]), a date subtitle, the filter pill, the quick filter ([UI-59]) and view options.
// [UI-24] On the phone, a bar and a line under it (ADR 193): "‹", the view's icon and name, the sync status beside "⋯"
// ([UI-76]: the sidebar's footer, where it is on the desktop, is under the list there), whose menu holds the quick
// filter and view options (ADR 188); under the name, the date and the count on two lines (ADR 249), or a view's need of
// repair; no filter pill.
import { headerLine, headerLineText, type BareCommandId, type SyncShown } from '@cinnabar/core';
import { computed } from 'vue';
import type { MenuItem } from '../logic/menu';
import BarBack from './BarBack.vue';
import BarMore from './BarMore.vue';
import CommandButton from './CommandButton.vue';
import FilterPill from './FilterPill.vue';
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';
import ScreenHeader from './ScreenHeader.vue';
import SyncStatus from './SyncStatus.vue';
import ViewSubtitle from './ViewSubtitle.vue';

// `menuOpen` defaults to undefined, not false (Vue's reading of an omitted boolean): left out, the menu keeps its own state (B-69)
const props = withDefaults(
  defineProps<{
    title: string;
    icon: IconName;
    tone?: ViewTone | undefined;
    filled?: boolean | undefined;
    filterSummary: string;
    /** [UI-04] ADR 212's amendment, point 11: the grouping's words, a button in the pill (none: ungrouped, or the summary says it all). */
    grouping?: string | undefined;
    /** [UI-04] The date line: the date, and how many tasks the view matches, in parts (ADR 248: "1 task", "8 in Someday"; a story may leave the count out). */
    date: string;
    count?: readonly string[] | undefined;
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
  }>(),
  {
    count: undefined,
    grouping: undefined,
    problem: undefined,
    tone: undefined,
    filled: false,
    selected: undefined,
    quickOn: false,
    back: false,
    menu: undefined,
    menuOpen: undefined,
    selecting: false,
    newTask: false,
    sync: undefined,
  },
);
/** [UI-04] [UI-49] The date line, decided once: what the subtitle draws and what its tooltip says. */
const line = computed(() => headerLine(props.date, props.count ?? [], props.selected, props.selecting));
const emit = defineEmits<{ command: [id: BareCommandId]; menu: [open: boolean] }>();
// [UI-61] Each button runs the command its tooltip names (ADR 101); "⋯" is the view's menu (ADR 188).
</script>

<template>
  <div class="view-header">
    <!-- [UI-24] ADR 193: one grid, so the line starts under the name whatever the text size makes "‹" and the glyph (review F3 of 92ccb28) -->
    <div v-if="back" class="phone-head">
      <BarBack command="view.showViews" icon class="head-back" />
      <span class="glyph" :class="`tone-${tone ?? 'mute'}`"
        ><Icon :name="icon" size="l" :filled="filled" :stroke="1.5"
      /></span>
      <h1 class="screen-title bar-name">{{ title }}</h1>
      <span class="bar-end">
        <SyncStatus v-if="sync" :sync="sync" class="bar-sync" />
        <CommandButton v-if="selecting" command="selection.done" label="Done" class="bar-button bare-button"
          >Done</CommandButton
        >
        <BarMore
          v-else-if="menu"
          label="View actions"
          :items="menu"
          :open="menuOpen"
          @toggled="(o) => emit('menu', o)"
          @command="(id) => emit('command', id)"
        />
      </span>
      <p class="phone-line" :class="{ problem }">
        <template v-if="problem">{{ problem }}</template>
        <ViewSubtitle v-else :line="line" lines />
      </p>
    </div>
    <ScreenHeader v-else :title="title" :subtitle="headerLineText(line)" :icon="icon" :tone="tone" :filled="filled">
      <!-- [UI-96] ADR 187: beside the title, in the title's row -->
      <template #beside-title>
        <CommandButton v-if="newTask" v-slot="{ label }" command="task.new" class="new-task bare-button press-box"
          ><Icon name="plus" size="s" />{{ label }}</CommandButton
        >
      </template>
      <template #subtitle>
        <ViewSubtitle :line="line" />
      </template>
      <!-- [UI-04] ADR 249: on the title's line in a wide list, on their own line under it in a narrow one -->
      <template #actions>
        <FilterPill class="gives-way" :summary="filterSummary" :grouping="grouping" />
        <CommandButton
          command="view.quickFilter"
          icon
          class="header-button bare-button press-box"
          :class="{ on: quickOn }"
          :aria-pressed="quickOn ? 'true' : 'false'"
        >
          <Icon name="list-filter" size="m" />
        </CommandButton>
        <!-- [UI-85] D96: in the selection mode "⋯" gives way to Done in the desktop's arrangement too (an iPad, no keys: review F4 of da621b1) -->
        <CommandButton v-if="selecting" command="selection.done" label="Done" class="text-button">Done</CommandButton>
        <BarMore
          v-else-if="menu"
          look="header-button header-more press-box"
          label="View actions"
          :items="menu"
          :open="menuOpen"
          @toggled="(o) => emit('menu', o)"
          @command="(id) => emit('command', id)"
        />
      </template>
    </ScreenHeader>
  </div>
</template>

<style scoped>
.view-header {
  display: contents; /* the header's parts stay the list column's own */
}

/* [UI-24] ADR 193: "‹", the view's icon, its name (cut short when long) and the end on one row; the line under the name */
.phone-head {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  grid-template-areas: 'back glyph name end' '. . line line';
  align-items: center;
  column-gap: var(--space-2);
}

.head-back {
  grid-area: back;
}

.glyph {
  grid-area: glyph;
  display: flex;
}

.bar-name {
  grid-area: name;
  margin: 0;
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-bar-title); /* the display serif's other parts: .screen-title's */
  line-height: var(--leading-display);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.phone-line {
  grid-area: line;
  margin: 0;
  padding: 0 var(--space-4) var(--space-2) 0;
  min-width: 0; /* its lines are cut, never widening the grid's columns (ADR 249) */
  font-size: var(--text-subtitle);
  color: var(--mute);
}

.phone-line.problem {
  color: var(--red);
}

.bar-end {
  grid-area: end;
  display: flex;
  align-items: center;
  min-width: 0;
}

.bar-sync {
  font-size: var(--text-hint);
  line-height: var(--leading-text);
  color: var(--mute);
}

/* [UI-24] its words ("Can't reach relay") on two short lines, so the view's name keeps its room */
.bar-sync :deep(.sync-short) {
  max-width: var(--bar-sync-words);
  white-space: normal;
}

.new-task {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--control-h-small);
  padding: 0 var(--space-2);
  border-radius: var(--radius-control);
  color: var(--acc);
  font-size: var(--text-ui);
  white-space: nowrap;
}
</style>
