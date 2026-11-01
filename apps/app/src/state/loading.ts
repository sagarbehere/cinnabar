// Loading what the list shows (ADR 112): the one refresh (ADR 057), the open view's outline and the
// rows drawn from it, the selection following rows that left ([UI-48]), and the rows the list draws.
import { builtinViewId, displayOutline, LAST_VIEW, readLocal, setCollapsed, groupFieldOf, groupingOf, loadSchema, loadSidebarGroups, loadViews, ownValues, queryTasks, viewChips, viewCounts, viewNeedsRepair, type Clock, type CoreContext, type Outline, type Schema, type View, sortingOf, narrowed } from '@cinnabar/core';
import type { Filter } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { buildRows, CLICK_GUARD_MS, followRows, rowChips, timerNow, type ListRow, type RowData } from '@cinnabar/ui/logic';
import { computed, type ComputedRef, type ShallowRef } from 'vue';
import type { AppState } from './app-state';
import { selectIn } from './selection';

export interface LoadingDeps {
  state: AppState;
  core: CoreContext;
  /** The schema as the last refresh read it; the refresh writes it. */
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  clock: Clock;
  localState: LocalState;
}

/** ADR 057, ADR 159: a step of the one refresh, added by the module whose data it loads. */
export type OnRefresh = (step: () => Promise<void> | void) => void;

/** [UI-48] After the list changed: the selection and cursor follow the rows that left (`followRows`); `now` is what it draws. */
function followList(state: AppState, before: readonly string[], now: readonly string[]) {
  const f = followRows(before, now, state.selection, state.activeId);
  if (!f) return;
  state.selection = f.selection;
  if (f.closeDetail) state.detailOpen = false;
  if (f.cursor === 'keep') return;
  const { to, select } = f.cursor;
  if (to === null) {
    state.activeId = null;
    state.anchor = null;
  } else if (select) selectIn(state, now, to, 'replace'); // [UI-85] in the selection mode, the cursor alone (`selectIn`)
  else state.activeId = to;
}

/** [UI-59] [UI-48] [CMD-33] The open view's outline, the rows the list lays out from it, and what follows a change of it. */
function outlineLoader(d: LoadingDeps) {
  const { state } = d;
  /** [CMD-33] When a row last left the list: checkbox clicks right after it are ignored. */
  let rowLeftAt = 0;
  const justShifted = () => timerNow() - rowLeftAt < CLICK_GUARD_MS;

  /** [UI-59] What the list shows: the view's filter, narrowed by the quick filter while it's on. */
  const shownFilter = (v: View): Filter => narrowed(v.filter, state.quick?.applied ?? null); // [UI-59]

  /** [UI-95] Whether the open view's tasks are still being read: the outline is another view's. */
  const listPending = computed(() => state.outlineView !== state.viewId);
  /** The rows laid out from the outline as read, whichever view it was read for. */
  const outlineRows = computed<ListRow[]>(() =>
    buildRows(state.outline, {
      groupBy: d.view.value ? groupingOf(d.view.value) : null,
      collapsed: state.collapsed,
      titleOf: (id) => state.rows.get(id)?.title ?? d.schema.value?.filter.tasks?.titleOf(id) ?? '…',
      today: state.today,
    }),
  );
  const listRows = computed<ListRow[]>(() => (listPending.value ? [] : outlineRows.value)); // [UI-95] none of the last view's
  const keysOf = (rows: readonly ListRow[]) => rows.flatMap((r) => (r.kind === 'task' ? [r.key] : [])); // row keys ([FILT-14])
  const navigable = computed(() => keysOf(listRows.value));

  async function loadOutline() {
    const s = d.schema.value;
    if (!s) return; // the start failed
    const v = d.view.value;
    // [PROP-18] A view that needs repair shows nothing rather than stopping every refresh; no view left (every one
    // deleted) shows nothing too, and isn't still being read ([UI-95]).
    if (!v || viewNeedsRepair(s, v)) return showOutline({ items: [], count: 0 }, state.viewId);
    const groupField = groupFieldOf(v);
    const outline: Outline = await displayOutline(d.core, s, shownFilter(v), v.hierarchy_mode, { // grouping never changes it ([FILT-15])
      lingering: new Set(state.lingering.keys()),
      lingeringGroups: new Map([...state.lingering].flatMap(([id, l]) => (l.group !== undefined ? [[id, l.group] as const] : []))),
      sort: sortingOf(v), // [VIEW-11] R-72
      ...(groupField ? { groupField } : {}),
    });
    showOutline(outline, v.id);
  }

  /** The outline read for `viewId` becomes what the list shows; the selection and the click guard follow what left. */
  function showOutline(outline: Outline, viewId: string) {
    // [UI-48] what the list drew from: the last view's rows while this one's were read, so a selection of one of them
    // follows it out (the open view deleted: `settleView`; review F1 of 93f9fad)
    const before = keysOf(outlineRows.value);
    const was = state.outlineView === viewId ? state.outline.map((i) => i.id) : []; // switching views isn't rows leaving
    state.outline = outline.items;
    state.outlineView = viewId;
    const now = new Set(state.outline.map((i) => i.id));
    if (was.some((id) => !now.has(id))) rowLeftAt = timerNow(); // [CMD-33] a row left this view's list
    state.count = outline.count;
    state.shownBelow = outline.shownBelow ?? {}; // [UI-10] for the open-subtasks chip's label
    followList(state, before, navigable.value);
  }

  /**
   * [DATA-13] Expands or collapses a task's rows at once; the promise is the write that keeps it on
   * this device, made only when it changed.
   */
  function setExpanded(id: string, expanded: boolean): Promise<void> {
    if (state.collapsed.has(id) !== expanded) return Promise.resolve();
    if (expanded) state.collapsed.delete(id);
    else state.collapsed.add(id);
    return setCollapsed(d.localState, id, !expanded); // ADR 167: this task's change, so another window's collapses stay
  }

  return { justShifted, shownFilter, listPending, listRows, navigable, loadOutline, setExpanded };
}

/** The loaded task rows, and what the list draws of each. */
function rowCache(d: LoadingDeps) {
  const { state } = d;
  const loading = new Set<string>();
  /** ADR 183: the task rows the list shows (the virtualizer's, overscan included), as it last said. */
  let inView: readonly string[] = [];
  async function loadRows(ids: readonly string[], force = false) {
    const s = d.schema.value;
    if (!s) return;
    const wanted = ids.filter((id) => force || (!state.rows.has(id) && !loading.has(id)));
    if (!wanted.length) return;
    wanted.forEach((id) => loading.add(id));
    try {
      for (const r of await queryTasks(d.core, s, { ids: wanted })) state.rows.set(r.id, r);
    } finally {
      wanted.forEach((id) => loading.delete(id));
    }
  }

  const chipProps = computed(() => {
    const s = d.schema.value;
    const v = d.view.value;
    return s && v ? viewChips(v, s.properties) : []; // [PROP-14] ADR 100
  });
  const rowData = computed(() => {
    const out = new Map<string, RowData>();
    const s = d.schema.value; // asked once, not per row (R-86)
    for (const [id, r] of state.rows) {
      out.set(id, { title: r.title, status: r.status, chips: rowChips(r, { today: state.today, chipProps: chipProps.value, own: s ? ownValues(r, s) : undefined, shownBelow: state.shownBelow[id] ?? 0 }) });
    }
    return out;
  });
  /** [UI-29] ADR 183: the list's rows in view changed: load those without data. */
  function rowsInView(ids: readonly string[]): Promise<void> {
    inView = ids;
    return loadRows(ids);
  }
  return { loadRows, rowsInView, inView: () => inView, rowData };
}

export function createLoading(d: LoadingDeps) {
  const { state } = d;
  const outline = outlineLoader(d);
  const rows = rowCache(d);

  /** [VIEW-02] The view to open when the open one is gone: the last one, else Today (it may have been deleted), else the first left. */
  async function settleView() {
    if (state.views.some((v) => v.id === state.viewId)) return;
    const last = await readLocal(d.localState, LAST_VIEW);
    state.viewId = state.views.find((v) => v.id === last)?.id ?? state.views.find((v) => v.id === builtinViewId(d.core, 'today'))?.id ?? state.views[0]?.id ?? '';
  }

  /**
   * Reloads the rows the list shows (they may have changed), the top-level context rows and the selected tasks; ADR 183:
   * every other cached row is dropped, and loads again if it comes into view.
   */
  async function reloadRows() {
    const inOutline = new Set(state.outline.map((i) => i.id));
    const shown = rows.inView().filter((id) => inOutline.has(id));
    const headings = state.outline.filter((i) => i.depth === 0 && i.dimmed).map((i) => i.id);
    const kept = new Set([...shown, ...headings, ...state.selection]);
    for (const id of [...state.rows.keys()]) if (!kept.has(id)) state.rows.delete(id);
    await rows.loadRows([...kept], true);
    state.selection = state.selection.filter((id) => state.rows.has(id));
  }

  /** ADR 159: what the modules above show of loaded data, each their own step, in the order they were built. */
  const steps: (() => Promise<void> | void)[] = [];
  const onRefresh: OnRefresh = (step) => void steps.push(step);

  /** The refresh but its counts: what the list and the modules above show. The start's job (ADR 181 decision 4). */
  async function showList(): Promise<void> {
    state.today = d.clock.today();
    d.schema.value = await loadSchema(d.core);
    state.views = await loadViews(d.core);
    state.groups = await loadSidebarGroups(d.core);
    await settleView();
    await outline.loadOutline();
    await reloadRows();
    for (const step of steps) await step();
  }

  /** Every view's count: the sidebar shows some ([VIEW-15]), the header any ([UI-04], R-12). */
  async function countViews(): Promise<void> {
    const s = d.schema.value;
    if (!s) return; // the start failed: no views to count
    state.counts = await viewCounts(d.core, s, state.views);
  }

  /** ADR 057: the one refresh. Always inside a job (ADR 159), so none runs beside another. */
  async function refresh(): Promise<void> {
    await showList();
    await countViews(); // ADR 181: after the list, so it is drawn first
  }

  return { ...outline, ...rows, refresh, showList, countViews, onRefresh };
}
