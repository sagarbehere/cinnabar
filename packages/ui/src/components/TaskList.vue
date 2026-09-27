<script setup lang="ts">
// The task list: a virtualized ([UI-29]) ARIA tree ([UI-30]). The tree element keeps focus and
// points aria-activedescendant at the active row; keys are handled by the command registry.
import { useVirtualizer } from '@tanstack/vue-virtual';
import { computed, ref, watch } from 'vue';
import type { Chip as ChipData } from '../logic/format';
import type { ListRow } from '../logic/rows';
import Icon from './Icon.vue';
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
  activeId: string | null;
  editingId: string | null;
  /** Tasks completed during this visit (struck through). */
  struck: ReadonlySet<string>;
}>();
const emit = defineEmits<{
  select: [id: string, mode: 'replace' | 'extend' | 'toggle'];
  'toggle-complete': [id: string];
  'toggle-expand': [id: string];
  'toggle-completed': [parentId: string];
  rename: [id: string, title: string];
  'cancel-rename': [];
  open: [id: string];
  range: [ids: string[]];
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
    const i = props.rows.findIndex((r) => (r.kind === 'task' ? r.id : r.kind === 'completed-toggle' ? `c:${r.parentId}` : '') === id);
    if (i >= 0) virtualizer.value.scrollToIndex(i, { align: 'auto' });
  },
);

const activeDescendant = computed(() => {
  const id = props.activeId;
  if (!id) return undefined;
  return id.startsWith('c:') ? `completed-${id.slice(2)}` : `task-${id}`;
});

const onSelect = (id: string, e: MouseEvent) => {
  tree.value?.focus();
  emit('select', id, e.shiftKey ? 'extend' : e.metaKey || e.ctrlKey ? 'toggle' : 'replace');
};

defineExpose({ focus: () => tree.value?.focus() });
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
      <div v-for="r in rendered" :key="r.key" class="slot" :data-index="r.index" :style="{ transform: `translateY(${r.start}px)` }">
        <div v-if="r.row.kind === 'heading'" role="presentation" class="heading">{{ r.row.title }}</div>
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
          :title="data.get(r.row.id)?.title"
          :status="data.get(r.row.id)?.status ?? 'open'"
          :depth="r.row.depth"
          :chips="data.get(r.row.id)?.chips ?? []"
          :has-children="r.row.hasChildren"
          :expanded="r.row.expanded"
          :selected="selected.has(r.row.id)"
          :active="activeId === r.row.id"
          :editing="editingId === r.row.id"
          :dimmed="r.row.item.dimmed"
          :struck="struck.has(r.row.id) || r.row.item.completed === true"
          @select="(e: MouseEvent) => r.row.kind === 'task' && onSelect(r.row.id, e)"
          @toggle-complete="r.row.kind === 'task' && emit('toggle-complete', r.row.id)"
          @toggle-expand="r.row.kind === 'task' && emit('toggle-expand', r.row.id)"
          @rename="(t: string) => r.row.kind === 'task' && emit('rename', r.row.id, t)"
          @cancel-rename="emit('cancel-rename')"
          @open="r.row.kind === 'task' && emit('open', r.row.id)"
        />
      </div>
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
