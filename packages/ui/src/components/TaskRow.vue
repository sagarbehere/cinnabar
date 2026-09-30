<script setup lang="ts">
// One task in the list ([UI-07]): gutter chevron, circle checkbox, title, right-aligned chips.
// [UI-06] [UI-70] The row editor edits the title and the task's own fields (ADR 040).
import type { PropertyDef, RowEdit } from '@cinnabar/core';
import { nextTick, ref, watch } from 'vue';
import type { Chip as ChipData } from '../logic/format';
import type { OwnTint } from '../logic/quick-entry';
import Checkbox from './Checkbox.vue';
import Chip from './Chip.vue';
import DisclosureChevron from './DisclosureChevron.vue';
import EntryField from './EntryField.vue';
import LingerRing from './LingerRing.vue';

const props = defineProps<{
  id: string;
  /** The row's DOM id; a parent repeated in several date groups needs one per row ([FILT-14]). */
  domId?: string | undefined;
  title: string | undefined;
  status: string;
  depth: number;
  chips: readonly ChipData[];
  hasChildren: boolean;
  expanded: boolean;
  selected: boolean;
  active: boolean;
  editing: boolean;
  /** [UI-70] While editing: the task's own fields, as tints. */
  own?: readonly OwnTint[] | undefined;
  /** [CMD-44] What quick entry needs: the properties, existing tags and today. */
  quick?: { properties: readonly PropertyDef[]; tags: readonly string[]; today: string } | undefined;
  dimmed: boolean;
  struck: boolean;
  /** [UI-54] The row above / below is selected too: join into one block. */
  joinAbove?: boolean | undefined;
  joinBelow?: boolean | undefined;
  /** [FILT-15] Flat mode: the parent's title, shown as a "↳" hint. */
  parentTitle?: string | undefined;
  /** A short label after the title (e.g. "new parent" while dragging). */
  badge?: string | undefined;
  /** [UI-17], [UI-42] The task no longer matches the view and is about to leave it. */
  linger?: { kind: 'moved'; destination?: string | undefined; startedAt: number | null; durationMs: number } | undefined;
}>();
const emit = defineEmits<{
  select: [event: MouseEvent];
  'toggle-complete': [];
  'toggle-expand': [];
  /** [CMD-44] Enter or a click elsewhere with something changed. */
  rename: [edit: RowEdit];
  'cancel-rename': [];
  open: [];
  /** [UI-66] A tag chip was clicked. */
  tag: [tag: string];
}>();

const field = ref<InstanceType<typeof EntryField>>();
// Enter or Esc ends the edit; removing the field then fires a blur, which mustn't act again.
// (Declared before the watch below, which runs at once when a row is drawn already editing.)
let done = false;
const draft = ref('');
/** The title as it was when the editor opened: a refresh doesn't change what's being edited ([UI-53]). */
const saved = ref('');
watch(
  () => props.editing,
  async (editing) => {
    if (!editing) return;
    saved.value = props.title ?? '';
    draft.value = saved.value;
    done = false;
    await nextTick();
    field.value?.select(); // [UI-69] the title selected, as in Finder
  },
  { immediate: true },
);
/** [CMD-44] What Enter saves, or null when nothing changed; 'no title' when nothing is left for one. */
function edit(): RowEdit | null | 'no title' {
  const f = field.value;
  if (!f) return null;
  const q = f.parsed;
  const title = draft.value === saved.value ? saved.value : q.title;
  if (!title.trim()) return 'no title';
  const left = new Set(f.ownLeft.map((t) => t.id));
  const gone = (props.own ?? []).filter((t) => !left.has(t.id));
  const typed = q.spans.some((x) => x.counts);
  if (title === saved.value && !typed && !gone.length) return null;
  return {
    title,
    ...(typed ? { values: q.values } : {}),
    ...(gone.length ? { clear: { tags: gone.filter((t) => t.field === 'tags').map((t) => String(t.value)), fields: gone.filter((t) => t.field !== 'tags').map((t) => t.field) } } : {}),
  };
}
/** Enter saves (or does nothing without a title); a click elsewhere saves or, without a title, cancels. */
function finish(how: 'enter' | 'blur') {
  if (done) return;
  const e = edit();
  if (e === 'no title' && how === 'enter') return; // the summary line says "Needs a title"
  done = true;
  if (e && e !== 'no title') emit('rename', e);
  else emit('cancel-rename');
}
function onEditKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    finish('enter');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    done = true;
    emit('cancel-rename');
  }
}
</script>

<template>
  <div
    :id="domId ?? `task-${id}`"
    role="treeitem"
    class="row"
    :class="{ selected, active, dimmed, struck, leaving: linger?.kind === 'moved', 'join-above': joinAbove, 'join-below': joinBelow }"
    :aria-level="depth + 1"
    :aria-description="parentTitle ? `Subtask of ${parentTitle}` : undefined"
    :aria-selected="selected"
    :aria-expanded="hasChildren ? expanded : undefined"
    :style="{ paddingLeft: `calc(12px + ${depth} * var(--indent))` }"
    @click="emit('select', $event)"
    @dblclick="emit('open')"
  >
    <span class="gutter cell">
      <DisclosureChevron v-if="hasChildren" :expanded="expanded" :label="expanded ? 'Collapse' : 'Expand'" @toggle="emit('toggle-expand')" />
    </span>
    <span v-if="parentTitle" class="sub-hint cell" :title="`Subtask of ${parentTitle}`" aria-hidden="true">↳</span>
    <span class="cell"><Checkbox :status="status" :label="`Complete ${title ?? 'task'}`" @toggle="emit('toggle-complete')" /></span>
    <!-- [UI-56] The title and what follows it; in a narrow list the chips wrap under the title. -->
    <span class="body">
      <!-- Clicks inside the editor edit text; they don't select, open or drag the row. -->
      <span v-if="editing" class="editing" @click.stop @dblclick.stop @pointerdown.stop @focusout="finish('blur')">
        <EntryField
          ref="field"
          v-model="draft"
          label="Title"
          :saved="saved"
          :own="own ?? []"
          :properties="quick?.properties ?? []"
          :tags="quick?.tags ?? []"
          :today="quick?.today ?? ''"
          @keydown="onEditKey"
        />
      </span>
      <span v-else class="title" :class="{ parent: hasChildren }">{{ title ?? '…' }}</span>
      <span v-if="badge" class="badge cell">{{ badge }}</span>
      <span v-if="linger?.kind === 'moved'" class="destination cell">→ {{ linger.destination }}</span>
      <span v-if="!editing" class="spacer" />
      <span v-if="chips.length && !editing" class="chips cell"><Chip v-for="(c, i) in chips" :key="i" :chip="c" @tag="(t) => emit('tag', t)" /></span>
    </span>
    <span v-if="linger" class="cell"><LingerRing :running="linger.startedAt !== null" :started-at="linger.startedAt" :duration-ms="linger.durationMs" /></span>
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
  gap: 10px;
  min-height: var(--row-h);
  box-sizing: border-box;
  padding-right: 12px;
  border-radius: var(--radius-row);
  font-size: 15px;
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
  z-index: -1;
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

/* [UI-43] A context-only row is quieter than a match: regular weight, smaller, muted, a lighter
   checkbox (still >= 3:1) and plain-text chips. */
.row.dimmed {
  font-size: 14px;
}

.row.dimmed .title {
  color: var(--mute);
  font-weight: 400;
}

.row.dimmed :deep(.checkbox) {
  opacity: 0.75;
}

.row.dimmed :deep(.chip) {
  padding: 0;
  background: none;
}

.sub-hint {
  flex-shrink: 0;
  margin-right: -4px;
  font-size: 13px;
  color: var(--mute);
}

.row.leaving .title,
.row.leaving .chips {
  opacity: 0.55;
}

.destination {
  font-size: 13px;
  color: var(--mute);
  white-space: nowrap;
}

.row.struck .title {
  color: var(--mute);
  text-decoration: line-through;
}

.gutter {
  width: 16px;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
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
  min-width: min(10em, 50%);
  padding-block: calc((var(--row-h) - 1lh) / 2);
  line-height: 1.4;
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
  gap: 10px;
  min-width: 0;
}

.title.parent {
  font-weight: 500;
}

.badge {
  font-size: 13px;
  color: var(--acc);
  white-space: nowrap;
}

.spacer {
  flex: 1;
}

/* The title gives way first; the chips wrap only where they'd otherwise squeeze it (see .title). */
.chips {
  display: flex;
  flex-shrink: 0;
  max-width: calc(100% - min(10em, 50%) - 10px);
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px 8px;
  height: auto;
  min-height: var(--row-h);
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

  .chips {
    flex-basis: 100%;
    max-width: none;
    justify-content: flex-start;
    min-height: 0;
    margin-top: -6px;
    padding-bottom: 8px;
  }
}
</style>
