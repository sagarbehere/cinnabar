<script setup lang="ts">
// The task list: a virtualized ([UI-29]) ARIA tree ([UI-30]). The tree element keeps focus and
// points aria-activedescendant at the active row; keys are handled by the command registry.
import { useVirtualizer } from '@tanstack/vue-virtual';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { Chip as ChipData } from '../logic/format';
import { domIdOfKey, taskOfKey, type ListRow } from '../logic/rows';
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
  /** [UI-17] Tasks that stopped matching during this visit, with their countdowns. */
  lingering: ReadonlyMap<string, { kind: 'done' | 'moved'; destination?: string | undefined; startedAt: number | null }>;
  /** How long a countdown lasts. */
  lingerMs?: number | undefined;
  /** [UI-18] While dragging: the rows being moved, the drop line and the new parent. */
  drag?: { rows: ReadonlySet<string>; line: { index: number; depth: number } | null; newParentId: string | null } | null | undefined;
}>();
const emit = defineEmits<{
  /** A row was clicked: its key, since a parent can appear in several date groups ([FILT-14]). */
  select: [key: string, mode: 'replace' | 'extend' | 'toggle'];
  'toggle-complete': [id: string];
  'toggle-expand': [id: string];
  'toggle-completed': [parentId: string];
  rename: [id: string, title: string];
  'cancel-rename': [];
  /** A row was double-clicked: its key. */
  open: [key: string];
  range: [ids: string[]];
  /** A task row was dragged past the threshold; the app follows the pointer from here. */
  'drag-start': [id: string, event: PointerEvent];
}>();

const scroller = ref<HTMLElement>();
const tree = ref<HTMLElement>();
const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.rows.length,
    getScrollElement: () => scroller.value ?? null,
    estimateSize: (i: number) => (props.rows[i]?.kind === 'heading' ? 52 : 38),
    overscan: 12,
    getItemKey: (i: number) => props.rows[i]?.key ?? i,
  })),
);
const items = computed(() => virtualizer.value.getVirtualItems());
const rendered = computed(() => items.value.flatMap((v) => {
  const row = props.rows[v.index];
  return row ? [{ key: String(v.key), index: v.index, start: v.start, row }] : [];
}));
const selected = computed(() => new Set(props.selection));

// Ask for data of the rows in view (plus overscan).
watch(
  items,
  (visible) => {
    const ids = visible.flatMap((v) => {
      const r = props.rows[v.index];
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
    const i = props.rows.findIndex((r) => r.key === id);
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

const onSelect = (key: string, e: MouseEvent) => {
  tree.value?.focus();
  emit('select', key, e.shiftKey ? 'extend' : e.metaKey || e.ctrlKey ? 'toggle' : 'replace');
};

// ---------------------------------------------------------------- dragging ([UI-18])

let pressed: { id: string; x: number; y: number } | null = null;
function onPointerDown(e: PointerEvent, id: string) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, [role=checkbox]')) return;
  pressed = { id, x: e.clientX, y: e.clientY };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', release, { once: true });
}
function onPointerMove(e: PointerEvent) {
  if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5) return;
  const id = pressed.id;
  release();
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
  return l ? { ...l, durationMs: props.lingerMs ?? 10_000 } : undefined;
};
const rowIdOf = (r: ListRow) => (r.kind === 'task' ? r.id : r.kind === 'heading' ? r.taskId : undefined);

defineExpose({ focus: () => tree.value?.focus(), hitTest, indentPx });
</script>

<template>
  <div ref="scroller" class="scroller">
    <div
      ref="tree"
      role="tree"
      class="tree"
      tabindex="0"
      :aria-label="label"
      aria-multiselectable="true"
      :aria-activedescendant="activeDescendant"
      :style="{ height: `${virtualizer.getTotalSize()}px` }"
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
        :style="{ transform: `translateY(${r.start}px)` }"
        @pointerdown="r.row.kind === 'task' && onPointerDown($event, r.row.id)"
      >
        <div v-if="r.row.kind === 'heading'" role="presentation" class="heading">
          {{ r.row.title }}<span v-if="drag?.newParentId != null && r.row.taskId === drag.newParentId" class="badge">new parent</span>
        </div>
        <div
          v-else-if="r.row.kind === 'completed-toggle'"
          :id="`completed-${r.row.parentId}`"
          role="treeitem"
          class="completed"
          :class="{ active: activeId === `c:${r.row.parentId}` }"
          :aria-level="r.row.depth + 1"
          :aria-expanded="r.row.expanded"
          :aria-selected="false"
          :style="{ paddingLeft: `calc(38px + ${r.row.depth} * var(--indent))` }"
          @click="emit('toggle-completed', r.row.parentId)"
        >
          {{ r.row.expanded ? 'Hide' : 'Show' }} {{ r.row.count }} completed
        </div>
        <TaskRow
          v-else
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
          :active="activeId === r.row.key"
          :editing="editingKey === r.row.key"
          :dimmed="r.row.item.dimmed"
          :struck="lingering.get(r.row.id)?.kind === 'done' || r.row.item.completed === true"
          :linger="lingerOf(r.row.id)"
          :badge="drag?.newParentId === r.row.id ? 'new parent' : undefined"
          @select="(e: MouseEvent) => r.row.kind === 'task' && onSelect(r.row.key, e)"
          @toggle-complete="r.row.kind === 'task' && emit('toggle-complete', r.row.id)"
          @toggle-expand="r.row.kind === 'task' && emit('toggle-expand', r.row.id)"
          @rename="(t: string) => r.row.kind === 'task' && emit('rename', r.row.id, t)"
          @cancel-rename="emit('cancel-rename')"
          @open="r.row.kind === 'task' && emit('open', r.row.key)"
        />
      </div>
      <div
        v-if="drag?.line && lineTop !== null"
        class="drop-line"
        aria-hidden="true"
        :style="{ top: `${lineTop - 1}px`, left: `calc(38px + ${drag.line.depth} * var(--indent))` }"
      />
    </div>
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

.completed {
  display: flex;
  align-items: center;
  height: 32px;
  font-size: 13px;
  color: var(--mute);
  border-radius: var(--radius-row);
  cursor: pointer;
}

.completed.active {
  outline: 2px solid var(--acc);
  outline-offset: -2px;
}

.empty {
  padding: 24px 38px;
  color: var(--mute);
}
</style>
