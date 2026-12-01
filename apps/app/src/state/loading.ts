// Loading what the list shows (ADR 112): the one refresh (ADR 057), the open view's outline and the
// rows drawn from it, the selection following rows that left ([UI-48]), and the rows the list draws.
import {
  clockJumped,
  viewToOpen,
  dayOf,
  displayOutline,
  instantMs,
  withHeld,
  LAST_VIEW,
  readLocal,
  foldOf,
  isFolded,
  isGroupFolded,
  groupOrderOf,
  listGroupingOf,
  loadSchema,
  loadSidebarGroups,
  loadViews,
  schemaAt,
  ownValues,
  queryTasks,
  viewChips,
  viewCounts,
  listNeedsRepair,
  type Clock,
  type CoreContext,
  type Outline,
  type Schema,
  type View,
  sortingOf,
  narrowed,
  DEFAULT_TIME_FORMAT,
  DEFAULT_WORKDAYS,
} from '@cinnabar/core';
import { namesNow, type Filter } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import {
  buildRows,
  groupRowsOf,
  rowsMoved,
  followRows,
  rowChips,
  type ListRow,
  type RowData,
} from '@cinnabar/ui/logic';
import { computed, markRaw, type ComputedRef, type ShallowRef } from 'vue';
import type { AppState } from './app-state';
import { clickGuard, type GuardNote } from './click-guard';
import { heldDataOf, heldIdsOf, heldRowsOf } from './held';
import { selectIn } from './selection';
import type { JobMeasure } from '../job-measure';
import type { OnRefresh } from '../runner';

export interface LoadingDeps {
  state: AppState;
  core: CoreContext;
  /** The schema as the last refresh read it; the refresh writes it. */
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  clock: Clock;
  localState: LocalState;
  /** ADR 223: a step of the job running now, timed for a slow job's line (the runner's `timed`). */
  timed: JobMeasure['timed'];
  /** [CMD-33] ADR 242's amendment: calls back once what the page shows now has been painted (`afterPaint`); nothing waits for it. */
  afterPaint: (then: () => void) => void;
  /** [CMD-33] ADR 242's amendment, decision 4: whether the click guard only watches, and where it notes what it saw. */
  guard: { watches: boolean; noted: (note: GuardNote) => void; hiddenMs: () => number };
}

/** [UI-108] ADR 223: what a jump of the clock within the day runs besides the minute (the reminders' plan posted). */
export type OnJump = (step: () => void) => void;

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
  } else if (select)
    selectIn(state, now, to, 'replace'); // [UI-85] in the selection mode, the cursor alone (`selectIn`)
  else state.activeId = to;
}

/** How the open view's outline is read: the lingering tasks drawn where they were, its sort and grouping, the entry row's parent. */
function outlineReading(state: AppState, v: View, s: Schema) {
  const grouping = listGroupingOf(v, s.filter);
  return {
    lingering: new Set(state.lingering.keys()),
    lingeringGroups: new Map(
      [...state.lingering].flatMap(([id, l]) => (l.group !== undefined ? [[id, l.group] as const] : [])),
    ),
    lingeringTimes: new Map(
      [...state.lingering].flatMap(([id, l]) => (l.time !== undefined ? [[id, l.time] as const] : [])),
    ), // [VIEW-20]
    lingeringSort: new Map(
      [...state.lingering].flatMap(([id, l]) => (l.sort !== undefined ? [[id, l.sort] as const] : [])),
    ), // [VIEW-11] [CMD-33] each in place, sorted by the values it was drawn with
    sort: sortingOf(v), // [VIEW-11] R-72
    ...(grouping ? { grouping } : {}),
    ...(state.entry && state.entry.parent !== null && state.entry.parent === state.landing.parent
      ? { context: new Set([state.entry.parent]) }
      : {}), // [CMD-29] the view's parent, while the entry row is under it, drawn though nothing below it matches (only it: review F1 of 3ca6efd)
  };
}

/** [UI-59] [UI-48] [CMD-33] The open view's outline, the rows the list lays out from it, and what follows a change of it. */
function outlineLoader(d: LoadingDeps) {
  const { state } = d;
  const guard = clickGuard({ afterPaint: d.afterPaint, ...d.guard });

  /** [UI-59] What the list shows: the view's filter, narrowed by the quick filter while it's on. */
  const shownFilter = (v: View): Filter => narrowed(v.filter, state.quick?.applied ?? null); // [UI-59]

  /** [UI-95] Whether the open view's tasks are still being read: the outline is another view's. */
  const listPending = computed(() => state.outlineView !== state.viewId);
  /** [DATA-13] [CMD-55] The open view's fold (ADR 188). */
  const openFold = computed(() => foldOf(state.folds, state.viewId));
  /** The rows laid out from the outline as read, whichever view it was read for. */
  const outlineRows = computed<ListRow[]>(() =>
    buildRows(state.outline, {
      ...groupRowsOf(d.view.value, d.schema.value?.filter), // [VIEW-18] ADR 212: the grouping, a choice property's groups' headings
      ...emptyHeadingsOf(state, d.view.value, d.schema.value), // [CMD-29] B-169, [VIEW-18] ADR 212 (a): empty groups' headings
      collapsed: { has: (key: string) => isFolded(openFold.value, key) }, // [CMD-55] the open view's fold: one lookup a row
      groupFolded: (value) => isGroupFolded(openFold.value, value), // [CMD-55] ADR 212's amendment (b): its groups' too
      groupCounts: state.groupCounts, // [UI-43] core's (R-504)
      titleOf: (id) => state.rows.get(id)?.title ?? d.schema.value?.filter.tasks?.titleOf(id) ?? '…',
      today: state.today,
    }),
  );
  const listRows = computed<ListRow[]>(() => (listPending.value ? [] : outlineRows.value)); // [UI-95] none of the last view's
  const keysOf = (rows: readonly ListRow[]) => rows.flatMap((r) => (r.kind === 'task' ? [r.key] : [])); // row keys ([FILT-14])
  /** [CMD-61] The rows held after a repeating task's completion: each held task's and those drawn below it. */
  const heldIds = computed(() => heldIdsOf(state.lingering));
  /** [CMD-33] ADR 192: a task completed out of the view stays drawn, but the selection passes over it, as if it had left; [CMD-61] a held row too. */
  const navigable = computed(() =>
    keysOf(
      listRows.value.filter(
        (r) => r.kind !== 'task' || (state.lingering.get(r.id)?.kind !== 'completion' && !heldIds.value.has(r.id)),
      ),
    ),
  );

  async function loadOutline() {
    const s = d.schema.value;
    if (!s) return; // the start failed
    const v = d.view.value;
    // [PROP-18] A view that needs repair shows nothing rather than stopping every refresh, but one whose grouping alone is
    // gone lists its tasks ungrouped ([VIEW-18]); no view left (every one deleted) shows nothing too, and isn't still being read ([UI-95]).
    if (!v || listNeedsRepair(s, v)) return showOutline({ items: [], count: 0 }, state.viewId);
    const outline: Outline = await displayOutline(
      d.core,
      s,
      shownFilter(v),
      v.hierarchy_mode,
      outlineReading(state, v, s),
    ); // grouping never changes it ([FILT-15])
    const held = heldRowsOf(state.lingering); // [CMD-61] drawn where they were, their live rows left out
    showOutline(held.length ? { ...outline, items: withHeld(outline.items, held) } : outline, v.id);
  }

  /** The outline read for `viewId` becomes what the list shows; the selection and the click guard follow what left. */
  function showOutline(outline: Outline, viewId: string) {
    // [UI-48] what the list drew from: the last view's rows while this one's were read, so a selection of one of them
    // follows it out (the open view deleted: `settleView`; review F1 of 93f9fad); [CMD-33] a task just completed out of
    // the view among them, which `navigable` now passes over
    const before = keysOf(outlineRows.value);
    const sameView = state.outlineView === viewId;
    const was = sameView ? state.outline : []; // switching views is a new list, not rows moving
    state.outline = markRaw(outline.items); // B-87: raw (app-state.ts)
    state.outlineView = viewId;
    state.count = outline.count;
    state.shownBelow = outline.shownBelow ?? {}; // [UI-10] for the open-subtasks chip's label
    state.groupCounts = outline.groupCounts ?? {}; // [UI-43] the headings' counts, R-504
    followList(state, before, navigable.value);
    if (!sameView)
      guard.close(); // [CMD-33] ADR 242: another view's list, not the rows that moved
    else if (rowsMoved(was, state.outline)) guard.moved(); // [CMD-33] ADR 242: a row appeared, left or moved
  }

  const { ignored, unasked } = guard;
  return { ignored, unasked, shownFilter, listPending, listRows, navigable, heldIds, loadOutline };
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
    return s && v ? viewChips(v, s.properties, s.builtinChips) : []; // [PROP-14] ADR 100, ADR 190
  });
  const rowData = computed(() => {
    const out = new Map<string, RowData>();
    const s = d.schema.value; // asked once, not per row (R-86)
    const held = heldDataOf(state.lingering); // [CMD-61] a held row is drawn as it was, not as it is now
    for (const [id, live] of [...state.rows, ...[...held].filter(([id]) => !state.rows.has(id))]) {
      const r = held.get(id) ?? live;
      out.set(id, {
        title: r.title,
        status: r.status,
        chips: rowChips(r, {
          today: state.today,
          timeZone: d.clock.timeZone,
          timeFormat: s?.timeFormat ?? DEFAULT_TIME_FORMAT,
          workdays: s?.workdays ?? DEFAULT_WORKDAYS,
          chipProps: chipProps.value,
          own: s ? ownValues(r, s) : undefined,
          shownBelow: state.shownBelow[id] ?? 0,
          phone: state.phone,
        }),
      });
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

/**
 * The groups whose headings are drawn though they hold no task: [VIEW-18] ADR 212 (a), while a task is dragged in a view
 * grouped by a choice property, every option's and "No value", so a drop can land in any; [CMD-29] B-169, a top-level
 * entry row's group, drawn with the row before the group holds a task, not for a row drawn after a task or under a parent,
 * which is drawn there (review F3 of cdae5a0), nor for an option the property no longer has (its task takes none).
 */
function emptyHeadingsOf(state: Pick<AppState, 'entry' | 'drag'>, v: View | undefined, s: Schema | null) {
  if (!v || !s) return {};
  const grouping = listGroupingOf(v, s.filter);
  const options = grouping && 'property' in grouping ? grouping.options : undefined; // core's: only the options the property has (R-502)
  const e = state.entry;
  const entryGroup = e && e.parent === null && typeof e.place !== 'object' ? e.group : undefined;
  const values =
    state.drag && options
      ? [...options, '']
      : entryGroup !== undefined && (!options || entryGroup === '' || options.includes(entryGroup))
        ? [entryGroup]
        : [];
  return values.length ? { emptyGroups: { values, order: groupOrderOf(grouping) } } : {};
}

/** The minute's tick: the lists naming now read again, or everything refreshed after a new day (ADR 223: not a jump within it). */
function minuteTicks(
  d: LoadingDeps,
  outline: ReturnType<typeof outlineLoader>,
  o: { refresh: () => Promise<void>; jumped: () => void },
) {
  const { state } = d;
  /**
   * [UI-100] [FILT-22] The minute moved (a job, ADR 159): the schema reads now as this minute (`schemaAt`), and the open list
   * and the counts whose filter names now are read again; nothing else is (ADR 200 decision 13). The rows a list newly
   * shows load as any do, through the range it draws (ADR 183).
   */
  async function minuteMoved(): Promise<void> {
    const s = d.schema.value;
    if (!s) return; // the start failed
    d.schema.value = schemaAt(s, d.clock);
    const v = d.view.value;
    if (v && namesNow(outline.shownFilter(v))) await d.timed('the outline', outline.loadOutline);
    const moving = state.views.filter((x) => namesNow(x.filter));
    if (!moving.length) return;
    const moved = d.schema.value;
    state.counts = { ...state.counts, ...(await d.timed('the counts', () => viewCounts(d.core, moved, moving))) };
  }

  /**
   * [DATA-03] [UI-100] [UI-108] The minute's turn, the one clock tick (R-453, D156; ADR 073 decision 10 as amended): a new
   * day (its date or zone) refreshes everything, the reminders' plan with it; else the minute moves, and, the clock moved
   * other than by about a minute since the last turn (a wake, the clock set, the page shown after a while hidden, or a
   * turn held in the queue that long), the reminders are planned again (ADR 223: data changed elsewhere meanwhile comes
   * through sync's own changes, so nothing else is read again).
   */
  let seen = { day: dayOf(d.clock), at: instantMs(d.clock.now()) };
  async function minuteTurn(): Promise<void> {
    const now = { day: dayOf(d.clock), at: instantMs(d.clock.now()) };
    const jumped = clockJumped(seen.at, now.at);
    const newDay = now.day !== seen.day;
    seen = now;
    if (newDay) return o.refresh();
    await minuteMoved();
    if (jumped) o.jumped();
  }
  return { minuteMoved, minuteTurn };
}

export function createLoading(d: LoadingDeps) {
  const { state } = d;
  const outline = outlineLoader(d);
  const rows = rowCache(d);

  /** [VIEW-02] The view to open when the open one is gone: the last one, else Today (it may have been deleted), else the first left. */
  async function settleView() {
    if (state.views.some((v) => v.id === state.viewId)) return;
    const last = await readLocal(d.localState, LAST_VIEW);
    state.viewId = viewToOpen(state.views, last, d.core);
  }

  /**
   * Reloads the rows the list shows (they may have changed), the top-level context rows and the first selected task (the
   * detail pane's, when it is the one; a drag loads its own first task); ADR 183: every other cached row is dropped, and loads again if it comes into view.
   * R-319: the selection as a whole is read by its summary (`selection.ts`), which also drops the tasks gone from it.
   */
  async function reloadRows() {
    const inOutline = new Set(state.outline.map((i) => i.id));
    const shown = rows.inView().filter((id) => inOutline.has(id));
    const headings = state.outline.filter((i) => i.depth === 0 && i.dimmed).map((i) => i.id);
    const kept = new Set([...shown, ...headings, ...state.selection.slice(0, 1)]);
    for (const id of [...state.rows.keys()]) if (!kept.has(id)) state.rows.delete(id);
    await rows.loadRows([...kept], true);
  }

  /** ADR 159: what the modules above show of loaded data, each their own step, in the order they were built. */
  const steps: (() => Promise<void>)[] = []; // each timed under its label, kept with it as the module gave it
  const onRefresh: OnRefresh = (label, step) => void steps.push(() => d.timed(label, async () => step()));
  const jumpSteps: (() => void)[] = [];
  const onJump: OnJump = (step) => void jumpSteps.push(step);

  /** The refresh but its counts: what the list and the modules above show. The start's job (ADR 181 decision 4). */
  async function showList(): Promise<void> {
    state.today = d.clock.today();
    d.schema.value = await d.timed('the schema', () => loadSchema(d.core));
    state.views = await d.timed('the views', () => loadViews(d.core));
    state.groups = await d.timed('the sidebar groups', () => loadSidebarGroups(d.core));
    await settleView();
    await d.timed('the outline', outline.loadOutline);
    await d.timed('the rows', reloadRows);
    for (const step of steps) await step();
  }

  /** Every view's count: the sidebar shows some ([VIEW-15]), the header any ([UI-04], R-12). */
  async function countViews(): Promise<void> {
    const s = d.schema.value;
    if (!s) return; // the start failed: no views to count
    state.counts = await d.timed('the counts', () => viewCounts(d.core, s, state.views));
  }

  const { minuteMoved, minuteTurn } = minuteTicks(d, outline, { refresh, jumped: () => jumpSteps.forEach((j) => j()) });

  /** ADR 057: the one refresh. Always inside a job (ADR 159), so none runs beside another. */
  async function refresh(): Promise<void> {
    await showList();
    await countViews(); // ADR 181: after the list, so it is drawn first
  }

  // [CMD-33] ADR 242: the minute's and the day's turns move rows nobody asked to move
  const turns = {
    minuteMoved: () => outline.unasked('clock', minuteMoved),
    minuteTurn: () => outline.unasked('clock', minuteTurn),
  };
  return { ...outline, ...rows, refresh, showList, countViews, ...turns, onRefresh, onJump };
}
