<script setup lang="ts">
// [UI-04] [UI-63] A screen's header in the list's place (ADR 132): its glyph and title in the display serif, a subtitle
// under them, and the screen's actions. ADR 249: laid out by the list's width alone, never by its text, so nothing a
// click, a key or a change of data does moves the list under the pointer: from `--header-beside-w` the actions sit on
// the title's line, the pill giving way first; under it, always on a line of their own. The title and the subtitle are
// one line each, cut with "…", the whole text in their tooltips. The view's header and the Trash draw it.
// `beside-title`: a control beside the title ([UI-96] New task). `actions`: the screen's buttons; one marked `.gives-way`
// shrinks first. `subtitle`, the slot: the subtitle's text drawn with
// controls in it (a view's "N selected"), as the `subtitle` prop says it.
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';

defineProps<{
  title: string;
  /** [UI-04] The subtitle's whole text: drawn, unless the `subtitle` slot draws it richer, and its tooltip where the line is cut (ADR 249). */
  subtitle: string;
  icon: IconName;
  tone?: ViewTone | undefined;
  filled?: boolean | undefined;
}>();
</script>

<template>
  <div class="screen-header">
    <header class="header">
      <div class="titles">
        <div class="title-row">
          <span class="glyph" :class="`tone-${tone ?? 'mute'}`"
            ><Icon :name="icon" size="xl" :filled="filled" :stroke="1.5"
          /></span>
          <h1 class="title screen-title cut-line" :title="title">{{ title }}</h1>
          <slot name="beside-title" />
        </div>
        <div class="subtitle cut-line" :title="subtitle">
          <slot name="subtitle">{{ subtitle }}</slot>
        </div>
      </div>
      <div class="actions"><slot name="actions" /></div>
    </header>
  </div>
</template>

<style scoped>
/* ADR 249: the container whose width chooses the arrangement: the list column's, as it has no padding. Its font size is
   the body text's, set here rather than inherited, so `em` in its query grows with the text size ([UI-94]) wherever it
   is drawn */
.screen-header {
  container: screen-header / inline-size;
  font-size: var(--text-body);
}

.header {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-10) var(--margin-screen) var(--space-2);
}

.titles {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.title-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.title {
  margin: 0;
}

.subtitle {
  /* under the title's words: the glyph, as icons scale, and the title row's gap */
  padding-left: calc(var(--icon-xl) * var(--icon-scale) + var(--space-3));
  font-size: var(--text-subtitle);
  color: var(--mute);
}

/* On the title's line the actions are the header's own items, so the one a caller marks `.gives-way` (a view's pill)
   gives way before the titles (its own ellipsis), down to nothing, and the buttons never: a box around them couldn't
   shrink below the pill's whole text. The first sits at the end of the line, whichever it is. */
.actions {
  display: contents;
}

.actions > :slotted(*) {
  flex-shrink: 0;
}

.actions > :slotted(:first-child) {
  margin-left: auto;
}

.actions > :slotted(.gives-way) {
  flex: 0 1000 auto;
  min-width: 0;
}

.actions:empty {
  display: none; /* the empty Trash's: no line of its own (ADR 249: no row is left to click) */
}

.glyph {
  display: flex;
}

/* `--header-beside-w` ([UI-04], ADR 249): under it, the actions on a line of their own, at the end */
@container screen-header (width < 52em) {
  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .titles {
    flex: none;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    align-self: flex-end;
    max-width: 100%;
  }
}
</style>
