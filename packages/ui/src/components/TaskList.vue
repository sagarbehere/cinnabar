<script setup lang="ts">
// The task list: a virtualized ([UI-29]) ARIA tree ([UI-30]). The tree element keeps focus and
// points aria-activedescendant at the active row; keys are handled by the command registry.
import {
  defaultRangeExtractor,
  observeElementOffset,
  useVirtualizer,
  type Range,
  type VirtualizerOptions,
} from '@tanstack/vue-virtual';
import { drawnEstimates, isDrawn, rowEstimates, rowHeight, tokenPx, useRowProbe } from '../logic/row-height';
import { chosenByPointer } from '../logic/chosen-by-pointer';
import { listRevealer } from '../logic/keep-in-view';
import { rowMarks } from '../logic/row-marks';
import { computed, ref, watch } from 'vue';
import {
  chipsInGroup,
  domIdOfKey,
  headingRole,
  isHeading,
  taskOfKey,
  tasksInView,
  withEntryRow,
  type EntryRow,
  type ListRow,
  type RowData,
} from '../logic/rows';
import { withKept } from '../logic/row-press';
import { useRowGestures } from '../logic/row-gestures';
import { hitAt, scrollSurface } from '../logic/list-surface';
import { SWIPE_COMMANDS } from '../logic/swipe';
import { useListEntry, type ListEntry } from '../logic/list-entry';
import { LINGER_MS } from '../logic/timing';
import { useCommand } from '../logic/key-hints';
import { everyKey, useFieldKeys } from '../logic/keymap';
import type { MenuItem } from '../logic/menu';
import type { QuickContext, RowOwn } from '../logic/quick-entry';
import { touchFirst, type BareCommandId, type Changed, type QuickValues, type RowEdit } from '@cinnabar/core';
import ContextMenu from './ContextMenu.vue';
import EntryField from './EntryField.vue';
import GroupHeading from './GroupHeading.vue';
import ListEntryRow from './ListEntryRow.vue';
import QuickAddSheet from './QuickAddSheet.vue';
import TaskRow from './TaskRow.vue';

// `menuOpen` defaults to undefined, not false: Vue reads an omitted boolean prop as false, which would close the menu (B-69)
const props = withDefaults(
  defineProps<{
    label: string;
    rows: readonly ListRow[];
    /** [UI-95] The open view's tasks are still being read: no rows, and no "Nothing here." yet. */
    pending?: boolean;
    /** Loaded row data by task id; rows without data show a placeholder until loaded. */
    data: ReadonlyMap<string, RowData>;
    selection: readonly string[];
    /** [UI-54] The row each selected task was chosen on (decision 16 of ADR 212's amendment of 2026-11-23: one copy tinted). */
    chosen?: ReadonlyMap<string, string> | undefined;
    /** The active row's key (a task id, or `<id>@<group>` in date groups). */
    activeId: string | null;
    editingId: string | null;
    /** [UI-70] The task being edited: its own values and their tints. */
    editOwn?: RowOwn | undefined;
    /** [UI-90] The task being edited: the text its editor opens with, kept while the app was hidden (ADR 175). */
    editText?: string | undefined;
    /** [UI-17] Tasks that stopped matching during this visit, with their countdowns; [CMD-33] a completion's is drawn as its task is now. */
    lingering: ReadonlyMap<
      string,
      { kind: 'countdown'; destination: string; startedAt: number | null } | { kind: 'completion' } | { kind: 'series' }
    >;
    /** [CMD-61] The rows held after a repeating task's completion: not selected, pressed, swiped or given the row menu; their checkbox takes the step back. */
    held?: ReadonlySet<string> | undefined;
    /** How long a countdown lasts. */
    lingerMs?: number | undefined;
    /** [UI-55] [UI-110] ADR 239: a place asked from outside the list: a jump to the row `to`, or its top (null); each `n` once. */
    jump?: { to: string | null; n: number } | undefined;
    /** [UI-25] ADR 187 point 4: the task the phone's sheet just made, ringed for `ms`. */
    made?: { id: string; ms: number } | null | undefined;
    /** [UI-55] [UI-69] How long a click waits for a second; DOUBLE_CLICK_MS unless a test shortens it. */
    doubleClickMs?: number | undefined;
    /**
     * [UI-31] Don't outline the keyboard cursor's row (after a mouse click, until the next key).
     * Phrased as "hide" because Vue reads an omitted boolean prop as false.
     */
    hideCursor?: boolean | undefined;
    /** [UI-25] The phone's arrangement: the entry is a sheet over the screen, not a row in the list (D75). */
    phone?: boolean | undefined;
    /** [UI-66] The main pointer is a finger (a phone, an iPad): a row's tag chips are text, not links (B-78). */
    finger?: boolean | undefined;
    /** [UI-85] The selection mode: a tap on a row or its checkbox selects (D80). */
    selecting?: boolean | undefined;
    /** [CMD-27] [UI-52] The entry row: after which row key (null: first), at what indent. */
    entry?: ListEntry | null | undefined;
    /** [CMD-36] What quick entry needs: the properties, existing tags, today and the week start. */
    quick: QuickContext;
    /** [UI-50] The right-click menu for the selection: commands with their keys (a separator before an item if set). */
    menu?: readonly MenuItem[] | undefined;
    /** [UI-18] While dragging: the rows being moved, the drop line and the new parent. */
    drag?:
      | { rows: ReadonlySet<string>; line: { index: number; depth: number } | null; newParentId: string | null }
      | null
      | undefined;
    /** [UI-87] B-67: false when its owner (the store's `menu`) has closed the row's menu, as Back does; left out, the menu keeps its own state. */
    menuOpen?: boolean | undefined;
    /** [UI-50] [UI-83] B-149: a finger's lifted row let go: resolves once it is selected and, on the phone, painted so; its menu opens then. Left out, at once. */
    beforeMenu?: ((key: string) => Promise<void>) | undefined;
  }>(),
  {
    editOwn: undefined,
    editText: undefined,
    lingerMs: undefined,
    held: undefined,
    jump: undefined,
    made: undefined,
    doubleClickMs: undefined,
    hideCursor: false,
    phone: false,
    finger: false,
    selecting: false,
    entry: undefined,
    menu: undefined,
    drag: undefined,
    chosen: () => new Map(),
    menuOpen: undefined,
    beforeMenu: undefined,
  },
);
const emit = defineEmits<{
  /** A row was clicked: its key, since a parent can appear in several date groups ([FILT-14]). */
  select: [key: string, mode: 'replace' | 'extend' | 'toggle', inputAt?: number, pickedAt?: number];
  /** [CMD-44] The row editor closed: saved (the list ran `task.rename` on its task, ADR 164) or cancelled. */
  'end-rename': [];
  /** A row was double-clicked: its key, and [CMD-33] when (`inputAt`), for the app's click guard (ADR 242). */
  open: [key: string, inputAt: number];
  range: [ids: string[]];
  /** [CMD-27] The entry row: Enter with a title, Tab, Shift+Tab, and ending (Esc, Enter on empty, a click elsewhere). */
  'entry-submit': [title: string, values?: QuickValues];
  'entry-indent': [];
  'entry-outdent': [];
  'entry-end': [title: string, values?: QuickValues];
  /** [UI-31] The list was clicked: hide the keyboard cursor until the next key. */
  pointer: [];
  /** [UI-50] A row was right-clicked (its key): select it unless it's already in the selection. */
  context: [key: string];
  /** [UI-50] A menu item was chosen: its command id. */
  command: [id: BareCommandId];
  /** [UI-87] B-67: the row's menu opened or closed. */
  menu: [open: boolean];
  /** A task row was dragged past the threshold; the app follows the pointer from here. */
  'drag-start': [id: string, event: PointerEvent];
}>();
// ADR 164: a gesture that runs a command runs it here: a double-click inside several selected opens their pane ([UI-55]);
// a second click on the one selected task's title opens its row editor ([UI-69]).
const { run } = useCommand();
/** [CMD-44] The row editor's save goes to the task it was opened on, whatever is selected by its turn (ADR 164), then the editor closes. */
function saveRowEdit(row: ListRow | EntryRow, edit: Changed<RowEdit>) {
  if (row.kind === 'task') void run('task.rename', { args: edit, tasks: [row.id] });
  emit('end-rename');
}

/** The rows as drawn, with the entry row while creating tasks (`withEntryRow`). */
const shownRows = computed(() => withEntryRow(props.rows, props.entry, !!props.phone));

const scroller = ref<HTMLElement>();
const tree = ref<HTMLElement>();
/** The virtualizer's first guess at a row's height, before it measures it. */
const estimated = drawnEstimates();
// [UI-55] [UI-69] [UI-18] What a press and a click on a row mean: `row-gestures.ts` (the click intent and the press).
/** [UI-50] Whether the right-click menu is open: a press on the rows then starts no drag. */
const menuHeld = ref(false);
const { intent, press } = useRowGestures({
  waitMs: props.doubleClickMs,
  selection: () => props.selection,
  editing: () => props.editingId !== null,
  menuOpen: () => menuHeld.value,
  phone: () => !!props.phone,
  finger: () => !!props.finger,
  selecting: () => !!props.selecting,
  select: selectRow,
  rename: (key) => run('task.rename', { tasks: [key] }),
  openPane: () => run('detail.open', {}),
  open: (key, inputAt) => emit('open', key, inputAt),
  dragStart: (id, e) => emit('drag-start', id, e),
  swiped: (key, way, { inputAt, pickedAt }) =>
    run(SWIPE_COMMANDS[way], { row: key, guarded: { input: 'swipe', at: inputAt, pickedAt } }), // [CMD-33] ADR 242: guarded by its touch-down
  beforeMenu: (key) => (pointer.mark(key), props.beforeMenu?.(key)), // the row is under the finger: selecting it scrolls nothing (B-89)
});
useFieldKeys(
  'field',
  () => tree.value,
  everyKey(() => (intent.cancelEdit(), false)),
); // any key cancels the row editor's wait, and goes on (ADR 102)
watch(() => props.selection.join('|'), intent.cancelEdit);
/** A row chosen by the pointer (a click, a tap, a lifted row let go in the selection mode): selected, and marked as the pointer's (B-89). */
function selectRow(key: string, mode: 'replace' | 'extend' | 'toggle', inputAt?: number, pickedAt?: number) {
  pointer.mark(key);
  emit('select', key, mode, inputAt, pickedAt);
}
// [UI-87] R-331: the offset only while shown: hidden, it reads 0, which TanStack's settling timer took after a scroll (Quick find, then Back).
const shownOffset: VirtualizerOptions<HTMLElement, Element>['observeElementOffset'] = (v, cb) =>
  observeElementOffset(v, (at, moving) => void (isDrawn(scroller.value) && cb(at, moving)));
const virtualizer = useVirtualizer(
  computed(() => ({
    count: shownRows.value.length,
    getScrollElement: () => scroller.value ?? null,
    estimateSize: (i: number) => (isHeading(shownRows.value[i]) ? estimated.heading : estimated.task),
    overscan: 12,
    getItemKey: (i: number) => shownRows.value[i]?.key ?? i,
    rangeExtractor: (range: Range) =>
      withKept(
        defaultRangeExtractor(range),
        press.underFinger.value === null ? -1 : shownRows.value.findIndex((r) => r.key === press.underFinger.value),
      ), // ADR 191: the row under a finger stays drawn (R-466: "held" is [CMD-61]'s)
    measureElement: rowHeight, // P3: a hidden list's rows keep their heights
    observeElementOffset: shownOffset,
  })),
);
/** R-261: a hidden probe drawn at a row's height tells the list when the rows' sizes change (`useRowProbe`). */
const rowProbe = ref<HTMLElement>();
useRowProbe(rowProbe, () => {
  // [UI-87] B-116: shown again with the same sizes, the heights measured stay: dropped, the rows above the scroll took
  // their guesses, and the list moved (two rows down, on the owner's iPhone, after the views screen)
  if (rowEstimates(estimated, drawnEstimates())) virtualizer.value.measure();
  revealer.shown(); // R-331: a row chosen, not yet seen in view (hidden meanwhile), and the person hasn't moved the list since
});
/** [UI-56] Rows are as tall as their wrapped titles: measure each one as it renders. */
const measure = (el: unknown) => {
  if (el instanceof Element) virtualizer.value.measureElement(el);
};
const items = computed(() => virtualizer.value.getVirtualItems());
const rendered = computed(() =>
  items.value.flatMap((v) => {
    const row = shownRows.value[v.index];
    return row ? [{ key: String(v.key), index: v.index, start: v.start, row }] : [];
  }),
);
/** [UI-54] [UI-18] The rows tinted as selected (one a task), joined to a tinted neighbour, and lit as a drop's new parent. */
const { selected, selectedAt, litParent } = rowMarks(shownRows, () => props);

// ADR 183: the task rows in view (plus overscan), each time they change: the store loads those without data and
// reloads only these on a refresh.
watch(items, (visible) => emit('range', tasksInView(visible.map((v) => shownRows.value[v.index]))), {
  immediate: true,
});

/** [UI-55] R-331: the one way the list brings a row into view (`listRevealer`): the active row, the task just made, the entry row. */
const revealer = listRevealer({
  scroller: () => scroller.value,
  keys: () => shownRows.value,
  // a jump's row first at the top, then placed a quarter down once drawn (`keepInView`)
  scrollToIndex: (i, how) => virtualizer.value.scrollToIndex(i, { align: how === 'jump' ? 'start' : 'auto' }),
});
const reveal = revealer.reveal;
/** [UI-55] The row a click, a right-click or a long-press made active: it is under the pointer, so its becoming active scrolls nothing (B-89). */
const pointer = chosenByPointer();
/** [UI-50] A right-click's or a long-press's row: its menu, the row marked as the pointer's. */
const contextOn = (key: string) => {
  pointer.mark(key);
  emit('context', key);
};
watch(
  () => [props.activeId, props.jump?.n] as const,
  ([id, n], [before, nBefore]) => {
    const jump = n === nBefore ? undefined : props.jump; // [UI-55] ADR 239: asked from outside the list
    if (jump?.to === null) revealer.toTop();
    else if (jump && id && jump.to === id) reveal(id, undefined, 'jump');
    else if (id === before) return;
    else if (pointer.takes(id) || !id)
      revealer.forget(); // the pointer's row, where the person is; or none
    else reveal(id);
  },
);
// [UI-25] The task the sheet just made is the active row already; it is revealed again once the sheet has closed.
watch(
  () => props.made?.id && props.activeId,
  (id) => id && reveal(id),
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
  intent.click({
    key,
    shift: e.shiftKey,
    toggle: e.metaKey || e.ctrlKey,
    onTitle: (e.target as HTMLElement).closest('.title') !== null,
    at: { x: e.clientX, y: e.clientY },
    detail: e.detail,
    inputAt: e.timeStamp,
  });
};

// ---------------------------------------------------------------- a press: a drag ([UI-18]), or on the phone a swipe ([UI-26])

/** How far a row is drawn across by a swipe ([UI-26]). */
const across = (r: ListRow | EntryRow) =>
  r.kind === 'task' && press.swipe.value?.key === r.key ? press.swipe.value.offset : 0;

/** [UI-18] The gap and the row under a point, for a drag (`list-surface.ts`). */
const hitTest = (x: number, y: number) => {
  const box = tree.value?.getBoundingClientRect();
  return box ? hitAt(box, virtualizer.value.measurementsCache, x, y) : null;
};
const indentPx = () => tokenPx('--indent', tree.value);

const lineTop = computed(() => {
  const line = props.drag?.line;
  if (!line) return null;
  const m = virtualizer.value.measurementsCache[line.index];
  return m ? m.start : virtualizer.value.getTotalSize();
});
const lingerOf = (id: string) => {
  const l = props.lingering.get(id);
  return l?.kind === 'countdown'
    ? { destination: l.destination, startedAt: l.startedAt, durationMs: props.lingerMs ?? LINGER_MS }
    : undefined; // [CMD-33] no mark, no ring
};

// ---------------------------------------------------------------- the entry row ([CMD-27], [UI-52])

/** [UI-25] The phone's sheet, which holds the entry there. */
const sheet = ref<InstanceType<typeof QuickAddSheet>>();
const {
  text: entryText,
  onParsed,
  task: entryTask,
  keepField: keepEntryField,
  submit: submitEntry,
} = useListEntry({
  entry: () => props.entry,
  rowCount: () => props.rows.length,
  phone: () => !!props.phone,
  tree: () => tree.value,
  scroller: () => scroller.value,
  sheet: () => sheet.value,
  rowKey: () => shownRows.value.find((r) => r.kind === 'entry')?.key,
  reveal,
  submit: (title, values) => emit('entry-submit', title, values),
  indent: () => emit('entry-indent'),
  outdent: () => emit('entry-outdent'),
  end: (title, values) => emit('entry-end', title, values),
});

// [UI-50] Only a right-click on a task row opens the menu; elsewhere in the list nothing opens.
function onTreeContextMenu(e: MouseEvent) {
  const row = (e.target as HTMLElement).closest('[role=treeitem]');
  if (row && !row.hasAttribute('data-held')) return; // [CMD-61] a held row has no menu
  e.preventDefault();
  e.stopPropagation();
}

defineExpose({ focus: () => tree.value?.focus(), hitTest, indentPx, ...scrollSurface(() => scroller.value) }); // [UI-18] ADR 191: scrolled at its edges by a drag
</script>

<template>
  <div ref="scroller" class="scroller" :class="{ phone, finger }">
    <div ref="rowProbe" class="row-probe" aria-hidden="true" />
    <ContextMenu
      label="Task actions"
      :items="menu ?? []"
      :open="menuOpen"
      :holds-own="press.holdsOwn"
      @select="(id) => emit('command', id)"
      @toggled="(o) => ((menuHeld = o), emit('menu', o))"
    >
      <div
        ref="tree"
        role="tree"
        class="tree no-select"
        :class="{ phone }"
        tabindex="0"
        :aria-label="label"
        aria-multiselectable="true"
        :aria-activedescendant="activeDescendant"
        :style="{ height: `${virtualizer.getTotalSize()}px` }"
        @contextmenu.capture="onTreeContextMenu"
        @pointerdown="emit('pointer')"
        @touchmove="press.touchMove"
      >
        <div
          v-for="r in rendered"
          :key="r.key"
          class="slot"
          :class="{
            placeholder: r.row.kind === 'task' && drag?.rows.has(r.row.id),
            lifted: press.lifted.value === r.key,
            'new-parent': litParent !== null && r.row.key === litParent,
            'just-made': r.row.kind === 'task' && r.row.id === made?.id,
          }"
          :data-index="r.index"
          :ref="measure"
          :style="{
            transform: `translate(${across(r.row)}px, ${r.start}px)`,
            '--made-ms': made ? `${made.ms}ms` : undefined,
          }"
          @pointerdown="r.row.kind === 'task' && !held?.has(r.row.id) && press.down($event, r.row.key, r.row.id)"
          @contextmenu="r.row.kind === 'task' && !held?.has(r.row.id) && contextOn(r.row.key)"
        >
          <div v-if="isHeading(r.row)" v-bind="headingRole(r.row)" class="heading group-heading">
            <GroupHeading
              v-if="r.row.kind === 'group'"
              :group="r.row.group"
              :title="r.row.title"
              :count="r.row.count"
              :folded="r.row.folded"
            />
            <template v-else>{{ r.row.title }}</template>
          </div>
          <ListEntryRow
            v-else-if="r.row.kind === 'entry'"
            v-model="entryText"
            :depth="r.row.depth"
            :placeholder="entry?.placeholder"
            :quick="quick"
            :finger="finger"
            :field-ref="keepEntryField"
            @parsed="onParsed"
          />
          <TaskRow
            v-else-if="r.row.kind === 'task'"
            :id="r.row.id"
            :row-key="r.row.key"
            :dom-id="domIdOfKey(r.row.key)"
            :parent-title="r.row.parentTitle"
            :title="data.get(r.row.id)?.title"
            :status="data.get(r.row.id)?.status ?? 'open'"
            :kind="data.get(r.row.id)?.kind ?? 'task'"
            :depth="r.row.depth"
            :chips="chipsInGroup(data.get(r.row.id)?.chips ?? [], r.row.item.shownInGroup)"
            :has-children="r.row.hasChildren"
            :expanded="r.row.expanded"
            :selected="selected.has(r.row.key)"
            :selecting="selecting"
            :active="!hideCursor && activeId === r.row.key"
            :join-above="selected.has(r.row.key) && selectedAt(r.index - 1)"
            :join-below="selected.has(r.row.key) && selectedAt(r.index + 1)"
            :editing="editingKey === r.row.key"
            :own="editingKey === r.row.key ? editOwn : undefined"
            :edit-text="editingKey === r.row.key ? editText : undefined"
            :quick="quick"
            :dimmed="r.row.item.dimmed"
            :linger="lingerOf(r.row.id)"
            :held="held?.has(r.row.id)"
            :badge="litParent === r.row.key ? 'new parent' : undefined"
            :plain-tags="touchFirst({ phone, finger })"
            @select="(e: MouseEvent) => r.row.kind === 'task' && onSelect(r.row.key, e)"
            @rename="(e: Changed<RowEdit>) => saveRowEdit(r.row, e)"
            @cancel-rename="emit('end-rename')"
            @open="(e: MouseEvent) => r.row.kind === 'task' && intent.doubleClick(r.row.key, e.timeStamp)"
          />
        </div>
        <div
          v-if="drag?.line && lineTop !== null"
          class="drop-line"
          aria-hidden="true"
          :style="{ top: `${lineTop - 1}px`, left: `calc(var(--row-check) + ${drag.line.depth} * var(--indent))` }"
        />
      </div>
    </ContextMenu>
    <div v-if="rows.length === 0 && !pending" class="empty">Nothing here.</div>
    <slot name="after" />
    <!-- [UI-25] On the phone the entry is this sheet: the entry row's text, keys and ending, with Add and Add another -->
    <QuickAddSheet
      v-if="phone && entry"
      ref="sheet"
      :title="entry.placeholder"
      :can-add="entryTask() !== null"
      @add="submitEntry"
    >
      <EntryField
        :ref="keepEntryField"
        v-model="entryText"
        :placeholder="entry.placeholder"
        :label="`${entry.placeholder} title`"
        v-bind="quick"
        finger
        @parsed="onParsed"
      />
    </QuickAddSheet>
  </div>
</template>

<style scoped>
.row-probe {
  position: absolute;
  visibility: hidden;
  width: 0;
  height: var(--row-h);
}

.scroller {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-1) calc(var(--margin-screen) - var(--row-pad)) var(--space-6); /* [UI-118] a row's chevron on the screen's edge */
}

/* [UI-25] [UI-96] On the phone and under a finger the list ends clear of the floating + (App.vue), so it never covers the
   last row: the +'s room above what it stands on, less the home indicator's, which #app's padding already keeps (R-280) */
.scroller.phone,
.scroller.finger {
  padding-bottom: calc(var(--fab-room) + var(--screen-bottom) - var(--safe-bottom));
}

.tree {
  position: relative;
  outline: none;

  /* [UI-56] Rows lay out by the list's width (TaskRow's `@container list`). */
  container: list / inline-size;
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

/* [UI-18] ADR 191: a row a finger has lifted, raised over its neighbours until it drags or is let go. */
.slot.lifted {
  z-index: var(--layer-over);
  border-radius: var(--radius-row);
  background: var(--bg);
  box-shadow: var(--shadow-drag);
}

.slot.new-parent > :deep(.row) {
  background: var(--acc-soft);
}

.drop-line {
  position: absolute;
  right: 12px;
  height: var(--drop-line);
  background: var(--acc);
  pointer-events: none;
}

.drop-line::before {
  content: '';
  position: absolute;
  left: -6px;
  top: -4px;
  width: var(--drop-dot);
  height: var(--drop-dot);
  border: 2px solid var(--acc);
  border-radius: 50%;
  background: var(--bg);
}

.heading {
  display: flex;
  align-items: flex-end;
  height: var(--heading-h);
  box-sizing: border-box;
  padding: 0 var(--row-pad) var(--space-1) var(--row-check);
  font-size: var(--text-heading);
}

.empty {
  padding: var(--space-6) var(--row-check);
  color: var(--mute);
}

/* [UI-26] On the phone a press across a row is its swipe: the list keeps only the scroll along it; D96: under a finger
   anywhere a press on a row scrolls until the row lifts (ADR 191: the lifted press's moves are then kept from the
   scroll by `row-press.ts`'s `touchMove`), so the browser keeps the same. */
.tree.phone .slot,
.scroller.finger .slot {
  touch-action: pan-y pinch-zoom;
}
</style>
