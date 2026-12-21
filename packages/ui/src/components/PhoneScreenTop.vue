<script setup lang="ts">
// [UI-24] [UI-87] ADR 264: the phone's bar, the top of every screen on it but a task's ([UI-84]): a view's list, Settings
// and its sections, Help and its pages, the Trash. "‹" alone at the top left, then the screen's icon (a view's, or the one
// the sidebar draws for Settings, Help and the Trash; none for a section or a page) and its title, on one row, the title
// cut short when long; at the end what the screen puts there (a view's sync status and "⋯"), and under the title a line
// of its own (a view's date and count), starting where the title starts whatever the text size.
import type { BareCommandId } from '@cinnabar/core';
import { ref } from 'vue';
import type { IconName, ViewTone } from '../logic/icons';
import BarBack from './BarBack.vue';
import Icon from './Icon.vue';

withDefaults(
  defineProps<{
    /** What "‹" runs: Back ([UI-87]); a view's list, back to the views screen (`view.showViews`, ADR 172). */
    command?: BareCommandId | undefined;
    /** This screen's title; none where its content has its own (an item's panel). */
    title?: string | undefined;
    /** The screen's icon, beside its title; none: the title alone. */
    icon?: IconName | undefined;
    tone?: ViewTone | undefined;
    filled?: boolean | undefined;
  }>(),
  { command: 'app.back', title: undefined, icon: undefined, tone: undefined, filled: false },
);
defineSlots<{ end?: () => unknown; line?: () => unknown }>();

const back = ref<{ focus: () => void }>();
/** [UI-87] A deeper screen coming up takes the focus at its "‹". */
defineExpose({ focus: () => back.value?.focus() });
</script>

<template>
  <!-- [UI-24] ADR 193: one grid, so the line starts under the title whatever the text size makes "‹" and the glyph -->
  <header class="phone-head" :class="{ bare: !icon }">
    <BarBack ref="back" :command="command" class="head-back" />
    <span v-if="icon" class="glyph" :class="`tone-${tone ?? 'mute'}`"
      ><Icon :name="icon" size="l" :filled="filled" :stroke="1.5"
    /></span>
    <h1 v-if="title" class="screen-title bar-name">{{ title }}</h1>
    <span v-if="$slots.end" class="bar-end"><slot name="end" /></span>
    <div v-if="$slots.line" class="bar-line"><slot name="line" /></div>
  </header>
</template>

<style scoped>
/* [UI-24] ADR 193: "‹", the icon, the title (cut short when long) and the end on one row; the line under the title */
.phone-head {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  grid-template-areas: 'back glyph name end' '. . line line';
  align-items: center;
  column-gap: var(--space-2);
  padding-bottom: var(--space-2); /* the room under the bar, or under its line */
}

/* ADR 264 decision 2: a screen without an icon has its title beside "‹", no empty column's gap between */
.phone-head.bare {
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: 'back name end' '. line line';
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

.bar-end {
  grid-area: end;
  display: flex;
  align-items: center;
  min-width: 0;
}

.bar-line {
  grid-area: line;
  min-width: 0; /* its lines are cut, never widening the grid's columns (ADR 249) */
}
</style>
