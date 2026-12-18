<script setup lang="ts">
// [UI-24] ADR 193: a screen's header on the phone, one bar and a line under it: "‹" at the top left, the screen's icon
// and name (cut short when long), what the screen puts at the bar's end, and under the name its line. A view's screen
// and the Trash ([UI-63]) draw it, so every screen in the list's place has its way back where the others have theirs.
// `end`: the bar's controls at the right. `line`: the text under the name.
import type { BareCommandId } from '@cinnabar/core';
import type { IconName, ViewTone } from '../logic/icons';
import BarBack from './BarBack.vue';
import Icon from './Icon.vue';

defineProps<{
  title: string;
  icon: IconName;
  tone?: ViewTone | undefined;
  filled?: boolean | undefined;
  /** What "‹" runs: a view's goes to the views screen (*Show views*), another screen's is Back ([UI-87]). */
  back: BareCommandId;
  /** The line says a problem (a view's need of repair), in red. */
  problem?: boolean | undefined;
}>();
</script>

<template>
  <!-- One grid, so the line starts under the name whatever the text size makes "‹" and the glyph -->
  <div class="phone-head">
    <BarBack :command="back" icon class="head-back" />
    <span class="glyph" :class="`tone-${tone ?? 'mute'}`"
      ><Icon :name="icon" size="l" :filled="filled" :stroke="1.5"
    /></span>
    <h1 class="screen-title bar-name">{{ title }}</h1>
    <span class="bar-end"><slot name="end" /></span>
    <p class="phone-line" :class="{ problem }"><slot name="line" /></p>
  </div>
</template>

<style scoped>
/* "‹", the icon, the name (cut short when long) and the end on one row; the line under the name */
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
</style>
