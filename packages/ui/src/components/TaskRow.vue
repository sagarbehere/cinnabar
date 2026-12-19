<script setup lang="ts">
// One task in the list ([UI-07]): gutter chevron, circle checkbox, title, right-aligned chips.
// [UI-06] [UI-70] The row editor edits the title and the task's own fields (ADR 040).
import { isDismissed, ROW_EDITOR_KEYS, type Changed, type RowEdit } from '@cinnabar/core';
import type { Status, TaskKind } from '@cinnabar/filter';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { shareTyped } from '../logic/typed';
import { titleLineChips, type Chip as ChipData } from '../logic/format';
import { domIdOfKey, taskOfKey } from '../logic/rows';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import { usePressOutside } from '../logic/press-outside';
import type { QuickContext, RowOwn } from '../logic/quick-entry';
import Checkbox from './Checkbox.vue';
import Chip from './Chip.vue';
import DisclosureChevron from './DisclosureChevron.vue';
import EntryField from './EntryField.vue';
import LingerRing from './LingerRing.vue';

const props = defineProps<{
  id: string;
  /** [CMD-55] The row's key: its chevron folds that row (a dimmed copy in a group folds alone, ADR 212's amendment of 2026-11-23). */
  rowKey: string;
  /** The row's DOM id; a parent repeated in several date groups needs one per row ([FILT-14]). */
  domId?: string | undefined;
  title: string | undefined;
  status: Status;
  /** [DATA-69] A task, or a reminder ([UI-122]). */
  kind: TaskKind;
  depth: number;
  chips: readonly ChipData[];
  hasChildren: boolean;
  expanded: boolean;
  selected: boolean;
  active: boolean;
  editing: boolean;
  /** [UI-70] While editing: the task's own values and their tints. */
  own?: RowOwn | undefined;
  /** [UI-90] While editing: the text it opens with in place of the title, kept while the app was hidden (ADR 175). */
  editText?: string | undefined;
  /** [CMD-44] What quick entry needs: the properties, existing tags, today and the week start; the row edits only with it. */
  quick?: QuickContext | undefined;
  dimmed: boolean;
  /** [UI-54] The row above / below is selected too: join into one block. */
  joinAbove?: boolean | undefined;
  joinBelow?: boolean | undefined;
  /** [UI-85] The selection mode: the checkbox is drawn, not pressed (a tap is the row's). */
  selecting?: boolean | undefined;
  /** [FILT-15] Flat mode: the parent's title, shown as a "↳" hint. */
  parentTitle?: string | undefined;
  /** A short label after the title (e.g. "new parent" while dragging). */
  badge?: string | undefined;
  /** [UI-17], [UI-42] The task no longer matches the view and is about to leave it. */
  linger?: { destination: string; startedAt: number | null; durationMs: number } | undefined;
  /** [CMD-61] Held after a repeating task's completion: inert, its checkbox taking back that step. */
  held?: boolean | undefined;
  /** [UI-24] [UI-66] Its tag chips are text, not links: on the phone (D79) and wherever the main pointer is a finger (B-78), so a tap there is the row's. */
  plainTags?: boolean | undefined;
}>();
const emit = defineEmits<{
  select: [event: MouseEvent];
  /** [CMD-44] Enter or a click elsewhere with something changed. */
  rename: [edit: Changed<RowEdit>];
  'cancel-rename': [];
  /** A double-click: its event, whose time the click guard reads ([CMD-33] ADR 242). */
  open: [e: MouseEvent];
}>();

/** [UI-56] The chips on the title's line in a narrow list, and the rest (`titleLineChips`). */
const split = computed(() => titleLineChips(props.chips));

const field = ref<InstanceType<typeof EntryField>>();
// Enter or Esc ends the edit; removing the field then fires a blur, which mustn't act again.
// (Declared before the watch below, which runs at once when a row is drawn already editing.)
let done = false;
let stopSharing: (() => void) | undefined;
onBeforeUnmount(() => stopSharing?.());
const draft = ref('');
/** The title as it was when the editor opened: a refresh doesn't change what's being edited ([UI-53]). */
const saved = ref('');
watch(
  () => props.editing,
  async (editing) => {
    stopSharing?.();
    stopSharing = undefined;
    if (!editing) return;
    saved.value = props.title ?? '';
    draft.value = props.editText ?? saved.value;
    stopSharing = shareTyped('rename', () => draft.value); // [UI-90] kept if the app is hidden mid-edit
    done = false;
    await nextTick();
    field.value?.select(); // [UI-69] the title selected, as in Finder
  },
  { immediate: true },
);
/**
 * [CMD-44] What Enter saves, or null when nothing changed (the summary line's own, R-70); 'blocked' when there is nothing it
 * may save: no title left, or [CMD-60] a repeat the write would refuse (R-435). The summary line says which.
 */
const edit = (): Changed<RowEdit> | null | 'blocked' => {
  const e = field.value?.rowEdit ?? null;
  return e === 'no title' || field.value?.refused ? 'blocked' : e;
};
/** Enter saves (or does nothing while blocked); a click elsewhere saves or, while blocked, cancels. */
function finish(how: 'enter' | 'blur') {
  if (done) return;
  const e = edit();
  if (e === 'blocked' && how === 'enter') return; // the summary line says why: "Needs a title", or the repeat's refusal
  done = true;
  if (e && e !== 'blocked') emit('rename', e);
  else emit('cancel-rename');
}
/** [CMD-44] The row editor's keys (ADR 102, `ROW_EDITOR_KEYS`): Enter saves, Esc cancels it all. */
const editKeys = bindKeys(ROW_EDITOR_KEYS, {
  save: () => () => finish('enter'),
  cancel: () => () => {
    done = true;
    emit('cancel-rename');
  },
});
useFieldKeys(
  'row-editor',
  () => field.value?.$el as Element | undefined,
  editKeys,
  () => props.editing,
);
// [CMD-44] A press elsewhere saves, as the blur below does: iOS sends none at a tap on empty space.
const editor = ref<HTMLElement>();
usePressOutside(
  () => props.editing && !!props.quick,
  (el) => !!editor.value?.contains(el),
  () => finish('blur'),
);
</script>

<template>
  <div
    :id="domId ?? domIdOfKey(id)"
    :data-task="taskOfKey(id)"
    role="treeitem"
    class="row"
    :class="{
      selected,
      active,
      dimmed,
      dismissed: isDismissed({ kind, status }),
      leaving: linger !== undefined,
      'join-above': joinAbove,
      'join-below': joinBelow,
    }"
    :aria-level="depth + 1"
    :aria-description="parentTitle ? `Subtask of ${parentTitle}` : undefined"
    :aria-selected="selected"
    :aria-expanded="hasChildren ? expanded : undefined"
    :style="{ paddingLeft: `calc(var(--row-pad) + ${depth} * var(--indent))` }"
    :data-held="held || undefined"
    @click="!held && emit('select', $event)"
    @dblclick="(e: MouseEvent) => !held && emit('open', e)"
  >
    <span class="gutter cell">
      <DisclosureChevron
        v-if="hasChildren"
        :expanded="expanded"
        :label="expanded ? 'Collapse' : 'Expand'"
        :row="rowKey"
      />
    </span>
    <span class="box cell"
      ><Checkbox :status="status" :kind="kind" :title="title" :row="id" guard :inert="selecting" :held="held"
    /></span>
    <!-- [FILT-15] After the checkbox, so the checkboxes line up down the list. -->
    <span v-if="parentTitle" class="sub-hint cell" :title="`Subtask of ${parentTitle}`" aria-hidden="true">↳</span>
    <!-- [UI-56] The title and what follows it; in a narrow list the chips wrap under the title. -->
    <span class="body">
      <!-- Clicks inside the editor edit text; they don't select, open or drag the row. -->
      <span
        v-if="editing && quick"
        ref="editor"
        class="editing"
        @click.stop
        @dblclick.stop
        @pointerdown.stop
        @focusout="finish('blur')"
      >
        <EntryField ref="field" v-model="draft" label="Title" :saved="saved" :own="own" v-bind="quick" />
      </span>
      <span v-else class="title" :class="{ parent: hasChildren }">{{ title ?? '…' }}</span>
      <span v-if="badge" class="badge cell">{{ badge }}</span>
      <span v-if="linger" class="destination cell">→ {{ linger.destination }}</span>
      <span v-if="!editing" class="spacer" />
      <span v-if="chips.length && !editing" class="trail cell"
        ><span v-if="split.lead.length" class="lead"
          ><Chip v-for="(c, i) in split.lead" :key="i" :chip="c" :plain="plainTags" /></span
        ><span v-if="split.rest.length" class="chips"
          ><Chip v-for="(c, i) in split.rest" :key="i" :chip="c" :plain="plainTags" /></span
      ></span>
    </span>
    <span v-if="linger" class="cell"
      ><LingerRing :running="linger.startedAt !== null" :started-at="linger.startedAt" :duration-ms="linger.durationMs"
    /></span>
  </div>
</template>

<style scoped>
/*
 * [UI-56] Titles wrap. Everything else sits in a cell one row tall, so it lines up with the title's
 * first line, and a one-line row is exactly --row-h.
 */
.row {
  display: flex;
  align-items: flex-start;
  gap: var(--row-gap);
  min-height: var(--row-h);
  box-sizing: border-box;
  padding-right: var(--row-pad);
  border-radius: var(--radius-row);
  font-size: var(--text-body);
  cursor: default;
}

/*
 * [UI-54] The selection highlight is a layer behind the row, so it can stop 2px short of a selected
 * row below and round the meeting corners less, without clipping the row or its cursor outline.
 */
.row {
  position: relative;
  isolation: isolate;
}

.row.selected::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: var(--layer-under);
  border-radius: var(--radius-row);
  background: var(--row-sel);
}

.row.selected.join-above::before {
  border-top-left-radius: var(--radius-join);
  border-top-right-radius: var(--radius-join);
}

.row.selected.join-below::before {
  bottom: 2px;
  border-bottom-left-radius: var(--radius-join);
  border-bottom-right-radius: var(--radius-join);
}

.row.active {
  outline: 2px solid var(--acc);
  outline-offset: -2px;
}

/* [UI-43] A context-only row is quieter than a match: regular weight, muted, a lighter checkbox (still >= 3:1) and
   plain-text chips; at a row's size ([UI-118]). */
.row.dimmed .title {
  color: var(--mute);
  font-weight: var(--weight-regular);
}

.row.dimmed :deep(.checkbox) {
  opacity: 0.75;
}

/* [UI-123] A dismissed reminder: its title muted, its weight a match's; told from a context row by its bell. */
.row.dismissed .title {
  color: var(--mute);
}

.row.dimmed :deep(.chip) {
  padding: 0;
  background: none;
}

.sub-hint {
  flex-shrink: 0;
  margin-right: calc(-1 * var(--space-1)); /* the arrow points at the title: nearer it than the row's gap */
  font-size: var(--text-control-small);
  color: var(--mute);
}

.destination {
  font-size: var(--text-control-small);
  color: var(--mute);
  white-space: nowrap;
}

.gutter,
.box {
  flex-shrink: 0;
  justify-content: center;
}

.gutter {
  width: var(--row-gutter);
}

.box {
  width: var(--row-box);
}

/*
 * [UI-32] B-70, D79: on the phone and under a finger the chevron's and the checkbox's press areas share the row's lead (the tokens widen it
 * there), each `--press-min` tall: the chevron's from where the row's level starts (its padding) to halfway across the gap after its gutter, the
 * checkbox's from there to the title, so a press reaches one control only. Each reach is `min(--press-min, …)`: none on
 * the desktop, where `--press-min` is 0. A percentage across is the control's own width.
 */
.gutter :deep(.chevron),
.box :deep(.checkbox) {
  position: relative;
}

.gutter :deep(.chevron)::before,
.box :deep(.checkbox)::before {
  content: '';
  position: absolute;
  inset-block: min(0px, calc((100% - var(--press-min)) / 2));
}

.gutter :deep(.chevron)::before {
  left: calc(-1 * min(var(--press-min), var(--row-pad) + (var(--row-gutter) - 100%) / 2));
  right: calc(-1 * min(var(--press-min), (var(--row-gutter) - 100%) / 2 + var(--row-gap) / 2));
}

.box :deep(.checkbox)::before {
  left: calc(-1 * min(var(--press-min), (var(--row-box) - 100%) / 2 + var(--row-gap) / 2));
  right: calc(-1 * min(var(--press-min), (var(--row-box) - 100%) / 2 + var(--row-gap)));
}

.cell {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  height: var(--row-h);
}

/* The title never gets squeezed below a readable width; when space runs out, the chips wrap. */
.title {
  flex: 0 1 auto;
  min-width: var(--row-title-min);
  padding-block: calc((var(--row-h) - 1lh) / 2);
  line-height: var(--leading-text);
  overflow-wrap: anywhere;
}

.editing {
  display: flex;
  flex: 1;
  min-width: 0;
}

.editing :deep(.qe-box) {
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
}

.body {
  display: flex;
  flex: 1;
  align-items: flex-start;
  gap: var(--row-body-gap);
  min-width: 0;
}

.title.parent {
  font-weight: var(--weight-medium);
}

.badge {
  font-size: var(--text-control-small);
  color: var(--acc);
  white-space: nowrap;
}

.spacer {
  flex: 1;
}

/* The title gives way first; the chips wrap only where they'd otherwise squeeze it (see .title). */

.trail {
  display: flex;
  flex-shrink: 0;
  max-width: calc(100% - var(--row-title-min) - var(--row-body-gap));
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1) var(--space-2);
  height: auto;
  min-height: var(--row-h);
}

/* [UI-56] In a wide list the two parts flow as one run of chips; a narrow list parts them (below) */
.lead,
.chips {
  display: contents;
}

.row.leaving .title,
.row.leaving .trail {
  opacity: 0.55;
}

/* [UI-56] A narrow list (the container is the list, see TaskList) puts the chips under the title. */
@container list (width < 560px) {
  .body {
    flex-wrap: wrap;
    row-gap: 0;
  }

  .title {
    flex: 1 1 0;
  }

  .spacer {
    display: none;
  }

  /* overdue and the count stay at the end of the title's line; the other chips go under the title */
  .trail {
    display: contents;
  }

  .lead {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--row-h);
  }

  .chips {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin-top: calc(-1 * var(--space-1)); /* under the title's line, nearer it than the row's room */
    padding-bottom: var(--space-2);
  }

  /* B-97: a new task's destination on a line of its own, as the chips: beside the title it ran past the phone's edge */
  .destination {
    flex-basis: 100%;
    margin-top: calc(-1 * var(--space-1)); /* under the title's line, nearer it than the row's room */
    padding-bottom: var(--space-2);
    white-space: normal;
  }
}
</style>
