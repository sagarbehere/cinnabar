<script setup lang="ts">
// The task list: a virtualized ([UI-29]) ARIA tree ([UI-30]). The tree element keeps focus and
// points aria-activedescendant at the active row; keys are handled by the command registry.
import { useVirtualizer } from '@tanstack/vue-virtual';
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuSeparator, ContextMenuTrigger } from 'reka-ui';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { Chip as ChipData } from '../logic/format';
import { domIdOfKey, taskOfKey, type ListRow } from '../logic/rows';
import { DOUBLE_CLICK_MS, LINGER_MS } from '../logic/timing';
import type { OwnTint } from '../logic/quick-entry';
import type { PropertyDef, QuickEntry, QuickValues, RowEdit } from '@cinnabar/core';
import EntryField from './EntryField.vue';
import TaskRow from './TaskRow.vue';

export interface RowData {
  title: string;
  status: string;
  chips: readonly ChipData[];
}

const props = defineProps<{
  label: string;
  rows: readonly ListRow[];
  /** Loaded row data by task id; rows without data show a placeholder until loaded. */
  data: ReadonlyMap<string, RowData>;
  selection: readonly string[];
  /** The active row's key (a task id, `<id>@<group>` in date groups, or `c:<parent>`). */
  activeId: string | null;
  editingId: string | null;
  /** [UI-70] The task being edited: its own fields, as tints. */
  editOwn?: readonly OwnTint[] | undefined;
  /** [UI-17] Tasks that stopped matching during this visit, with their countdowns. */
  lingering: ReadonlyMap<string, { kind: 'moved'; destination?: string | undefined; startedAt: number | null }>;
  /** How long a countdown lasts. */
  lingerMs?: number | undefined;
  /**
   * [UI-31] Don't outline the keyboard cursor's row (after a mouse click, until the next key).
   * Phrased as "hide" because Vue reads an omitted boolean prop as false.
   */
  hideCursor?: boolean | undefined;
  /** [CMD-27] [UI-52] The entry row: after which row key (null: first), at what indent. */
  entry?: { anchorKey: string | null; depth: number; placeholder: string } | null | undefined;
  /** [CMD-36] What quick entry needs: the properties, existing tags and today. */
  quick?: { properties: readonly PropertyDef[]; tags: readonly string[]; today: string } | undefined;
  /** [UI-50] The right-click menu for the selection: commands with their keys (a separator before an item if set). */
  menu?: readonly { id: string; label: string; keys?: string | undefined; separator?: boolean }[] | undefined;
  /** [UI-18] While dragging: the rows being moved, the drop line and the new parent. */
  drag?: { rows: ReadonlySet<string>; line: { index: number; depth: number } | null; newParentId: string | null } | null | undefined;
}>();
const emit = defineEmits<{
  /** A row was clicked: its key, since a parent can appear in several date groups ([FILT-14]). */
  select: [key: string, mode: 'replace' | 'extend' | 'toggle'];
  'toggle-complete': [id: string];
  'toggle-expand': [id: string];
  rename: [id: string, edit: RowEdit];
  /** [UI-69] A second click on the one selected task's title: open the row editor. */
  edit: [key: string];
  'cancel-rename': [];
  /** A row was double-clicked: its key. */
  open: [key: string];
  range: [ids: string[]];
  /** [CMD-27] The entry row: Enter with a title, Tab, ⇧Tab, and ending (Esc, Enter on empty, a click elsewhere). */
  'entry-submit': [title: string, values?: QuickValues];
  'entry-indent': [];
  'entry-outdent': [];
  'entry-end': [title: string, values?: QuickValues];
  /** [UI-31] The list was clicked: hide the keyboard cursor until the next key. */
  pointer: [];
  /** [UI-55] A double-click inside a selection of several: open the pane for all of them. */
  'open-selection': [];
  /** [UI-50] A row was right-clicked (its key): select it unless it's already in the selection. */
  context: [key: string];
  /** [UI-50] A menu item was chosen: its command id. */
  command: [id: string];
  /** A task row was dragged past the threshold; the app follows the pointer from here. */
  'drag-start': [id: string, event: PointerEvent];
  /** [UI-66] A tag chip was clicked. */
  tag: [tag: string];
}>();

type EntryRow = { kind: 'entry'; key: string; depth: number };
/** The rows as drawn: the list's rows plus the entry row while creating tasks ([CMD-27]). */
const shownRows = computed<(ListRow | EntryRow)[]>(() => {
  const e = props.entry;
  if (!e) return [...props.rows];
  const at = e.anchorKey === null ? 0 : props.rows.findIndex((r) => r.key === e.anchorKey) + 1;
  const rows: (ListRow | EntryRow)[] = [...props.rows];
  rows.splice(at > 0 ? at : e.anchorKey === null ? 0 : rows.length, 0, { kind: 'entry', key: '__entry', depth: e.depth });
  return rows;
});

const scroller = ref<HTMLElement>();
const tree = ref<HTMLElement>();
const virtualizer = useVirtualizer(
  computed(() => ({
    count: shownRows.value.length,
    getScrollElement: () => scroller.value ?? null,
    estimateSize: (i: number) => (shownRows.value[i]?.kind === 'heading' ? 52 : 38),
    overscan: 12,
    getItemKey: (i: number) => shownRows.value[i]?.key ?? i,
  })),
);
/** [UI-56] Rows are as tall as their wrapped titles: measure each one as it renders. */
const measure = (el: unknown) => {
  if (el instanceof Element) virtualizer.value.measureElement(el);
};
const items = computed(() => virtualizer.value.getVirtualItems());
const rendered = computed(() => items.value.flatMap((v) => {
  const row = shownRows.value[v.index];
  return row ? [{ key: String(v.key), index: v.index, start: v.start, row }] : [];
}));
const selected = computed(() => new Set(props.selection));

// Ask for data of the rows in view (plus overscan).
watch(
  items,
  (visible) => {
    const ids = visible.flatMap((v) => {
      const r = shownRows.value[v.index];
      return r?.kind === 'task' && !props.data.has(r.id) ? [r.id] : [];
    });
    if (ids.length) emit('range', ids);
  },
  { immediate: true },
);

// Keep the active row in view.
watch(
  () => props.activeId,
  (id) => {
    const i = shownRows.value.findIndex((r) => r.key === id);
    if (i >= 0) virtualizer.value.scrollToIndex(i, { align: 'auto' });
  },
);

const activeDescendant = computed(() => (props.activeId ? domIdOfKey(props.activeId) : undefined));

// The row whose title is being renamed: the active copy of the task, else its first row.
const editingKey = computed(() => {
  const id = props.editingId;
  if (!id) return null;
  if (props.activeId && taskOfKey(props.activeId) === id) return props.activeId;
  return props.rows.find((r) => r.kind === 'task' && r.id === id)?.key ?? null;
});

// [UI-55] A plain click on one task of a selection of several waits for a possible second click:
// a double-click opens the pane for all of them; a single click then selects just that task.
let reduceTimer: ReturnType<typeof setTimeout> | null = null;
let reduceTo: string | null = null;
const cancelReduce = () => {
  if (reduceTimer) clearTimeout(reduceTimer);
  reduceTimer = null;
};
/** A click on another row ends the wait: select just the waiting task now, then apply that click. */
const flushReduce = () => {
  const key = reduceTo;
  if (!reduceTimer || key === null) return;
  cancelReduce();
  emit('select', key, 'replace');
};
onBeforeUnmount(cancelReduce);

// [UI-69] A click on the title of the one selected task opens the row editor, once it's clear no
// second click follows. A double-click, another click, a key or a drag in the meantime cancels it.
let editTimer: ReturnType<typeof setTimeout> | null = null;
const cancelEdit = () => {
  if (editTimer) clearTimeout(editTimer);
  editTimer = null;
};
onBeforeUnmount(cancelEdit);
watch(() => props.selection.join('|'), cancelEdit);
/** Where the last press went down: a click that ends a drag doesn't open the editor. */
let pressedAt: { x: number; y: number } | null = null;
function wantsEdit(key: string, e: MouseEvent): boolean {
  const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
  const onTitle = (e.target as HTMLElement).closest('.title') !== null;
  const still = !pressedAt || Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) < 5;
  return plain && onTitle && still && props.editingId === null && props.selection.length === 1 && props.selection[0] === taskOfKey(key);
}

function onOpen(key: string) {
  cancelEdit();
  if (reduceTimer) {
    cancelReduce();
    emit('open-selection');
  } else emit('open', key);
}
/** [UI-54] Whether the drawn row above / below is also selected (rows then join into one block). */
const selectedAt = (i: number) => {
  const r = shownRows.value[i];
  return r?.kind === 'task' && selected.value.has(r.id);
};

const onSelect = (key: string, e: MouseEvent) => {
  tree.value?.focus();
  if (e.detail > 1) return; // the second click of a double-click: the double-click decides
  cancelEdit();
  if (wantsEdit(key, e)) {
    editTimer = setTimeout(() => {
      editTimer = null;
      emit('edit', key);
    }, DOUBLE_CLICK_MS);
  }
  flushReduce();
  const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey;
  if (plain && props.selection.length > 1 && selected.value.has(taskOfKey(key))) {
    reduceTo = key;
    reduceTimer = setTimeout(() => {
      reduceTimer = null;
      emit('select', key, 'replace');
    }, DOUBLE_CLICK_MS);
    return;
  }
  emit('select', key, e.shiftKey ? 'extend' : e.metaKey || e.ctrlKey ? 'toggle' : 'replace');
};

// ---------------------------------------------------------------- dragging ([UI-18])

let pressed: { id: string; x: number; y: number } | null = null;
function onPointerDown(e: PointerEvent, id: string) {
  pressedAt = { x: e.clientX, y: e.clientY };
  if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, [role=checkbox]')) return;
  pressed = { id, x: e.clientX, y: e.clientY };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', release, { once: true });
}
function onPointerMove(e: PointerEvent) {
  if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5) return;
  const id = pressed.id;
  release();
  cancelEdit();
  emit('drag-start', id, e);
}
function release() {
  pressed = null;
  window.removeEventListener('pointermove', onPointerMove);
}
onBeforeUnmount(release);

/** The gap (above which row) and the row under a point, in `rows` indexes. Null outside the list. */
function hitTest(x: number, y: number): { gap: number; hovered: number } | null {
  const box = tree.value?.getBoundingClientRect();
  if (!box || x < box.left || x > box.right) return null;
  const offset = y - box.top;
  const measured = virtualizer.value.measurementsCache;
  if (!measured.length) return { gap: 0, hovered: -1 };
  let hovered = measured.findIndex((m) => offset >= m.start && offset < m.end);
  if (hovered === -1) hovered = offset < 0 ? 0 : measured.length - 1;
  const m = measured[hovered]!;
  return { hovered, gap: offset > (m.start + m.end) / 2 ? hovered + 1 : hovered };
}
const indentPx = () => parseFloat(getComputedStyle(tree.value ?? document.documentElement).getPropertyValue('--indent')) || 24;

const lineTop = computed(() => {
  const line = props.drag?.line;
  if (!line) return null;
  const m = virtualizer.value.measurementsCache[line.index];
  return m ? m.start : virtualizer.value.getTotalSize();
});
const lingerOf = (id: string) => {
  const l = props.lingering.get(id);
  return l ? { ...l, durationMs: props.lingerMs ?? LINGER_MS } : undefined;
};
const rowIdOf = (r: ListRow | EntryRow) => (r.kind === 'task' ? r.id : r.kind === 'heading' ? r.taskId : undefined);

// ---------------------------------------------------------------- the entry row ([CMD-27], [UI-52])

const entryText = ref('');
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
/** [CMD-36] The entry row's text as quick entry reads it. */
let entryParsed: QuickEntry | null = null;
const onParsed = (q: QuickEntry) => (entryParsed = q);
/** What Enter creates: the title and fields, or null when nothing is left for the title. */
function entryTask(): { title: string; values: QuickValues } | null {
  const q = entryParsed;
  if (!q || !entryText.value.trim()) return null;
  return q.title ? { title: q.title, values: q.values } : null;
}
/** Keep the entry row focused and in view as it moves (after each new task, Tab, ⇧Tab). */
watch(
  () => (props.entry ? `${props.entry.anchorKey}|${props.entry.depth}|${props.rows.length}` : null),
  async (placed) => {
    if (placed === null) {
      entryText.value = '';
      return;
    }
    await nextTick();
    const i = shownRows.value.findIndex((r) => r.kind === 'entry');
    if (i >= 0) virtualizer.value.scrollToIndex(i, { align: 'auto' });
    await nextTick();
    // (The row is rendered in the virtual list's loop, so look the input up rather than use a ref.)
    tree.value?.querySelector<HTMLInputElement>('.entry-input')?.focus();
  },
  { immediate: true, flush: 'post' },
);
function onEntryKey(e: KeyboardEvent) {
  // The keys handled here stop here: by the time the event would reach the app's own handler,
  // the row may already be gone, and the same Enter would rename the selected task.
  if (['Enter', 'Escape', 'Tab'].includes(e.key)) e.stopPropagation();
  if (e.key === 'Enter') {
    e.preventDefault();
    const task = entryTask();
    // [CMD-36] Text with nothing left for a title creates nothing; the summary line says why.
    if (entryText.value.trim() && !task) return;
    entryText.value = '';
    // ADR 026: Enter creates the task and finishes; ⇧Enter creates it and opens the next row.
    if (task && e.shiftKey) emit('entry-submit', task.title, task.values);
    else finishEntry(task);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    entryText.value = '';
    finishEntry(null);
  } else if (e.key === 'Tab') {
    e.preventDefault();
    if (e.shiftKey) emit('entry-outdent');
    else emit('entry-indent');
  }
}
/**
 * Ends the entry (keeping a typed title as a task). The list takes the focus back at once, so a key
 * pressed right after lands on the list, not in the row that is about to go.
 */
function finishEntry(task: { title: string; values: QuickValues } | null) {
  tree.value?.focus();
  emit('entry-end', task?.title ?? '', task?.values);
}
/** A click outside the entry row ends the entry, keeping a typed title. */
function onDocumentPointer(e: PointerEvent) {
  if (!props.entry || (e.target as HTMLElement).closest('.entry, .qe-list')) return;
  const task = entryTask();
  entryText.value = '';
  emit('entry-end', task?.title ?? '', task?.values);
}
watch(() => props.entry !== null && props.entry !== undefined, (on) => {
  if (on) document.addEventListener('pointerdown', onDocumentPointer, true);
  else document.removeEventListener('pointerdown', onDocumentPointer, true);
}, { immediate: true });
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointer, true));

// [UI-50] Only a right-click on a task row opens the menu; elsewhere in the list nothing opens.
function onTreeContextMenu(e: MouseEvent) {
  if ((e.target as HTMLElement).closest('[role=treeitem]')) return;
  e.preventDefault();
  e.stopPropagation();
}

defineExpose({ focus: () => tree.value?.focus(), hitTest, indentPx });
</script>

<template>
  <div ref="scroller" class="scroller">
    <ContextMenuRoot>
    <ContextMenuTrigger as-child>
    <div
      ref="tree"
      role="tree"
      class="tree"
      tabindex="0"
      :aria-label="label"
      aria-multiselectable="true"
      :aria-activedescendant="activeDescendant"
      :style="{ height: `${virtualizer.getTotalSize()}px` }"
      @contextmenu.capture="onTreeContextMenu"
      @pointerdown="emit('pointer')"
      @keydown="cancelEdit"
    >
      <div
        v-for="r in rendered"
        :key="r.key"
        class="slot"
        :class="{
          placeholder: r.row.kind === 'task' && drag?.rows.has(r.row.id),
          'new-parent': drag?.newParentId != null && rowIdOf(r.row) === drag.newParentId,
        }"
        :data-index="r.index"
        :ref="measure"
        :style="{ transform: `translateY(${r.start}px)` }"
        @pointerdown="r.row.kind === 'task' && onPointerDown($event, r.row.id)"
        @contextmenu="r.row.kind === 'task' && emit('context', r.row.key)"
      >
        <div v-if="r.row.kind === 'heading'" role="presentation" class="heading">
          {{ r.row.title }}<span v-if="drag?.newParentId != null && r.row.taskId === drag.newParentId" class="badge">new parent</span>
        </div>
        <div v-else-if="r.row.kind === 'entry'" class="entry" :style="{ paddingLeft: `calc(12px + ${r.row.depth} * var(--indent))` }">
          <span class="entry-gutter" />
          <span class="entry-circle" aria-hidden="true" />
          <EntryField
            v-model="entryText"
            :placeholder="entry?.placeholder"
            :label="`${entry?.placeholder ?? 'New task'} title`"
            :described-by="entryText.trim() ? 'entry-hint' : undefined"
            :properties="quick?.properties ?? []"
            :tags="quick?.tags ?? []"
            :today="quick?.today ?? localToday()"
            @parsed="onParsed"
            @keydown="onEntryKey"
          />
          <!-- [UI-52] Once there's a title to save: which key finishes and which adds another (ADR 026). -->
          <span v-if="entryText.trim()" id="entry-hint" class="entry-hint"><b>⏎</b> done <span class="sep">·</span> <b>⇧⏎</b> add another</span>
        </div>
        <TaskRow
          v-else-if="r.row.kind === 'task'"
          :id="r.row.id"
          :dom-id="domIdOfKey(r.row.key)"
          :parent-title="r.row.parentTitle"
          :title="data.get(r.row.id)?.title"
          :status="data.get(r.row.id)?.status ?? 'open'"
          :depth="r.row.depth"
          :chips="data.get(r.row.id)?.chips ?? []"
          :has-children="r.row.hasChildren"
          :expanded="r.row.expanded"
          :selected="selected.has(r.row.id)"
          :active="!hideCursor && activeId === r.row.key"
          :join-above="selected.has(r.row.id) && selectedAt(r.index - 1)"
          :join-below="selected.has(r.row.id) && selectedAt(r.index + 1)"
          :editing="editingKey === r.row.key"
          :own="editingKey === r.row.key ? editOwn : undefined"
          :quick="quick ?? { properties: [], tags: [], today: localToday() }"
          :dimmed="r.row.item.dimmed"
          :struck="r.row.item.completed === true"
          :linger="lingerOf(r.row.id)"
          :badge="drag?.newParentId === r.row.id ? 'new parent' : undefined"
          @select="(e: MouseEvent) => r.row.kind === 'task' && onSelect(r.row.key, e)"
          @toggle-complete="r.row.kind === 'task' && emit('toggle-complete', r.row.id)"
          @toggle-expand="r.row.kind === 'task' && emit('toggle-expand', r.row.id)"
          @rename="(e: RowEdit) => r.row.kind === 'task' && emit('rename', r.row.id, e)"
          @cancel-rename="emit('cancel-rename')"
          @open="r.row.kind === 'task' && onOpen(r.row.key)"
          @tag="(t: string) => emit('tag', t)"
        />
      </div>
      <div
        v-if="drag?.line && lineTop !== null"
        class="drop-line"
        aria-hidden="true"
        :style="{ top: `${lineTop - 1}px`, left: `calc(38px + ${drag.line.depth} * var(--indent))` }"
      />
    </div>
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <!-- A chosen item may open a picker: don't pull focus back to the list when the menu closes. -->
      <ContextMenuContent class="cm-menu" aria-label="Task actions" @close-auto-focus.prevent>
        <template v-for="item in menu ?? []" :key="item.id">
          <ContextMenuSeparator v-if="item.separator" class="cm-separator" />
          <ContextMenuItem class="cm-item" @select="emit('command', item.id)">
            <span>{{ item.label }}</span><span v-if="item.keys" class="cm-keys">{{ item.keys }}</span>
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
    </ContextMenuRoot>
    <div v-if="rows.length === 0" class="empty">Nothing here.</div>
    <slot name="after" />
  </div>
</template>

<style scoped>
.scroller {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 36px 24px 22px;
}

.tree {
  position: relative;
  outline: none;

  /* [UI-56] Rows lay out by the list's width (TaskRow's `@container list`). */
  container: list / inline-size;
}

/* [UI-54] Clicks, shift-clicks and drags select tasks, never text. */
.tree {
  -webkit-user-select: none;
  user-select: none;
}

.slot {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.slot.placeholder {
  border-radius: var(--radius-row);
  outline: 1px dashed var(--line);
  outline-offset: -1px;
  background: repeating-linear-gradient(135deg, transparent 0 6px, var(--chip) 6px 7px);
}

.slot.placeholder > * {
  opacity: 0.35;
}

.slot.placeholder > :deep(.row) {
  outline: none;
  background: none;
}

.slot.new-parent > :deep(.row) {
  background: var(--acc-soft);
}

.drop-line {
  position: absolute;
  right: 12px;
  height: 2px;
  background: var(--acc);
  pointer-events: none;
}

.drop-line::before {
  content: '';
  position: absolute;
  left: -6px;
  top: -4px;
  width: 6px;
  height: 6px;
  border: 2px solid var(--acc);
  border-radius: 50%;
  background: var(--bg);
}

.badge {
  margin-left: 10px;
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 400;
}

.heading {
  display: flex;
  align-items: flex-end;
  height: 52px;
  box-sizing: border-box;
  padding: 0 12px 6px 38px;
  border-bottom: 1px solid var(--line);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  color: var(--acc);
}

.entry {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-height: var(--row-h);
  padding-right: 12px;
}

/* [UI-68] Level with the text's line, above the summary line. */
.entry > .entry-gutter,
.entry > .entry-circle,
.entry > .entry-hint {
  margin-top: calc((var(--row-h) - 18px) / 2);
}

.entry-hint {
  line-height: 18px;
  flex-shrink: 0;
  font-size: 12.5px;
  color: var(--mute);
  white-space: nowrap;
}

.entry-hint b {
  font-weight: 500;
}

.entry-hint .sep {
  margin: 0 4px;
}

/* [UI-52] A narrow list keeps the whole row for the title. */
@container list (width < 560px) {
  .entry-hint {
    display: none;
  }
}

.entry-gutter {
  width: 16px;
  flex-shrink: 0;
}

.entry-circle {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  box-sizing: border-box;
  border: 1.5px dashed var(--mute);
  border-radius: 50%;
}

.empty {
  padding: 24px 38px;
  color: var(--mute);
}
</style>

<style>
/* [UI-50] The right-click menu. Not scoped: it is teleported to <body>. Classes are prefixed cm-. */
.cm-menu {
  min-width: 200px;
  padding: 4px;
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  box-shadow: 0 8px 24px var(--line);
  font-family: var(--font-body);
  font-size: 13.5px;
  z-index: 50;
}

.cm-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  cursor: default;
  outline: none;
}

.cm-item[data-highlighted] {
  background: var(--row-sel);
}

.cm-keys {
  color: var(--mute);
  font-size: 12.5px;
}

.cm-separator {
  height: 1px;
  margin: 4px 6px;
  background: var(--line);
}
</style>
