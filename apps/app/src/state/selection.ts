// The task list's selection and the open view (ADR 112): which rows are selected, the cursor and
// the anchor a ⇧ extends from ([UI-74]), and opening a view, which starts it with nothing selected.
import { LAST_VIEW, selectionSummary, touchFirst, writeLocal, type CoreContext, type Schema } from '@cinnabar/core';
import type { TaskKind } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { extendRange, moveCursor, taskOfKey, tintedKeys } from '@cinnabar/ui/logic';
import { computed, markRaw, watch, type ComputedRef, type ShallowRef } from 'vue';
import { type Runner, type OnRefresh } from '../runner';
import type { AppState } from './app-state';

/**
 * R-342: the summary held for exactly these ids (read for `of`), else undefined, so a reader for another target (a row's
 * menu, a pane's rows) reads its own. As fresh as the list: every refresh reads it again before the modules after it.
 */
export function summaryFor(state: Pick<AppState, 'summary'>, ids: readonly string[]): AppState['summary'] | undefined {
  const held = state.summary;
  return held && held.of.length === ids.length && held.of.every((id, i) => id === ids[i]) ? held : undefined;
}

export interface SelectionDeps {
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  /** R-319: connects what runs at the end of every job (the store's runner). */
  afterEveryJob: (after: () => Promise<void> | void) => void;
  /** A step of the one refresh, timed under its label (ADR 223). */
  onRefresh: OnRefresh;
  /** The row keys the list draws, in order ([FILT-14]: a parent can have one in several date groups). */
  navigable: ComputedRef<string[]>;
  post: Runner['post'];
  enqueue: Runner['enqueue'];
  localState: LocalState;
  loadOutline: () => Promise<void>;
  /** Loads these tasks' rows, in the view or not (`loading.ts`). */
  loadRows: (ids: readonly string[]) => Promise<void>;
  /** [UI-17] Ends every countdown. */
  stopCountdowns: () => void;
  /** [UI-83] [UI-84] P2: once what the page shows now has been painted (`windowPainted`), before a phone screen comes over it. */
  painted: () => Promise<void>;
}

/**
 * The row key for a task id or key among the list's `keys` ([FILT-14]: a parent can have a row in several date
 * groups): the key itself, the active row if it's a copy of that task, else the task's first row.
 */
function keyIn(state: Pick<AppState, 'activeId'>, keys: readonly string[], idOrKey: string): string {
  if (keys.includes(idOrKey)) return idOrKey;
  if (state.activeId && taskOfKey(state.activeId) === idOrKey) return state.activeId;
  return keys.find((k) => taskOfKey(k) === idOrKey) ?? idOrKey;
}

/**
 * Selects a row by key (or a task by id) among the list's `keys`, inside a job; the selection itself holds task ids.
 * A function of the state, so loading hands the selection on without the module above it (ADR 159).
 * [UI-85] In the selection mode only a toggle (a tap) changes the selection: every other select moves the
 * cursor alone, so the bar never acts on a task nobody chose (R-287: a key, a task made, the reconcile).
 */
export function selectIn(
  state: AppState,
  keys: readonly string[],
  idOrKey: string,
  mode: 'replace' | 'extend' | 'toggle',
) {
  const key = keyIn(state, keys, idOrKey);
  const active = state.activeId; // the cursor before this select, which may decide a copy's tint
  state.activeId = key;
  if (state.selecting && mode !== 'toggle') return;
  const id = taskOfKey(key);
  if (mode === 'toggle') {
    // decision 16: a selected task's untinted copy takes the tint, the task kept; its tinted row, or a task not selected, toggles
    const elsewhere = state.selection.includes(id) && !tintedKeys(keys, state.selection, state.chosen, active).has(key);
    if (!elsewhere)
      state.selection = state.selection.includes(id)
        ? state.selection.filter((x) => x !== id)
        : [...state.selection, id];
    state.chosen = new Map([...state.chosen, [id, key]]);
  } else if (mode === 'extend' && state.anchor) {
    const range = extendRange(keys, state.anchor, key);
    state.selection = [...new Set(range.map(taskOfKey))];
    state.chosen = chosenIn(range); // each task's first copy in the range
  } else {
    state.selection = [id];
    state.anchor = key;
    state.chosen = new Map([[id, key]]);
  }
}

/** [UI-54] ADR 212's amendment of 2026-11-23, decision 16: the row each task was chosen on, among `keys`: its first. */
const chosenIn = (keys: readonly string[]): Map<string, string> => {
  const out = new Map<string, string>();
  for (const key of keys) if (!out.has(taskOfKey(key))) out.set(taskOfKey(key), key);
  return out;
};

/**
 * [CMD-55] The selection made `ids`, the active row the row of task `active` among `keys` (its anchor too): tasks a fold hid replaced by their parents
 * still shown. The selection mode stays as it is (R-287).
 */
export function reselect(state: AppState, keys: readonly string[], ids: readonly string[], active: string | null) {
  state.selection = [...ids];
  const key = active === null ? null : keyIn(state, keys, active); // a row's key (`id@group` in date groups), as `activeId` holds
  state.activeId = key;
  state.chosen = key ? new Map([[taskOfKey(key), key]]) : new Map(); // [UI-54] chosen on no row but the cursor's
  if (key) state.anchor = key;
}

/** [UI-85] Nothing selected, no anchor, and the selection mode over: Done, Back (and Esc) and opening a view, one way. */
export function selectNothing(s: { selecting: boolean; selection: readonly string[]; anchor: string | null }) {
  s.selecting = false;
  s.selection = [];
  s.anchor = null;
}

/** [UI-50] What a right-click on a row does, and a finger's lifted row let go before its menu opens (B-149). */
function rowContext(
  d: Pick<SelectionDeps, 'state' | 'post' | 'enqueue' | 'painted'>,
  selectNow: (key: string, mode: 'replace' | 'toggle') => void,
) {
  const { state } = d;
  /**
   * [UI-50] A right-click selects the row, unless it's already part of the selection.
   * [UI-85] In the selection mode a right-click (a trackpad's) adds the row to the selection, so its menu acts on what was chosen (R-287, D81); a finger's held row let go is a tap there, with no menu (ADR 191).
   * [UI-54] A copy of a task already selected is chosen like any other row: the tint moves to it (decision 16 of ADR 212's
   * amendment of 2026-11-23). Inside a job; whether a mark may have changed (the selection, or the row a task is tinted on).
   */
  function contextSelectNow(key: string): boolean {
    const id = taskOfKey(key);
    if (state.selection.includes(id)) {
      state.activeId = key;
      if (state.chosen.get(id) === key) return false;
      state.chosen = new Map([...state.chosen, [id, key]]);
      return true;
    }
    selectNow(key, state.selecting ? 'toggle' : 'replace');
    return true;
  }
  /** [UI-50] A right-click on a row, queued like a click (ADR 055). */
  const onRowContext = (key: string) => d.post(() => contextSelectNow(key), 'Select');
  /**
   * [UI-50] [UI-83] B-149: a finger's lifted row let go selects as its right-click will, before its menu opens: on the
   * phone the list is painted with that row marked first, so iOS's back-swipe picture under the menu marks it, not the
   * row marked before. A row already chosen changes no mark: nothing to wait for.
   */
  const rowMenuReady = async (key: string) => {
    await d.enqueue(async () => {
      if (contextSelectNow(key) && state.phone) await d.painted();
    }, 'Select');
  };
  return { onRowContext, rowMenuReady };
}

/** [UI-85] The selection mode: started with nothing selected, and ended as it stops being offered. */
function selectionMode(d: SelectionDeps) {
  const { state } = d;
  /**
   * [UI-85] D80: the selection mode starts with nothing selected, and leaving it empties the selection. [UI-87] P2 (review
   * F1 of ae731b6): on the phone the list is painted with nothing marked before the mode and its history entry come, so
   * iOS's back-swipe picture of the list marks nothing, as the list shows once the mode is left.
   */
  async function startSelecting() {
    selectNothing(state);
    if (state.phone) await d.painted();
    state.selecting = true;
  }
  const stopSelecting = () => selectNothing(state);
  // [UI-85] D96: the views screen, or leaving both the phone's arrangement and a finger, ends it (another view does, in `openView`)
  watch(
    () => touchFirst(state) && !(state.phone && state.phoneBase !== 'list'),
    (offered) => {
      if (!offered && state.selecting) stopSelecting();
    },
  );
  return { startSelecting, stopSelecting };
}

/** R-319: the selection's summary, kept at the end of every job and at every refresh. */
function selectionSummed(d: SelectionDeps) {
  const { state } = d;
  /**
   * R-319: the selection summed up from storage, every task of it (`selectionSummary`); the tasks gone since leave the
   * selection. Kept for the selection it was read for (`of`); raw, so ten thousand ids aren't made reactive.
   */
  async function summarize() {
    const s = d.schema.value;
    if (!s) return;
    const asked = state.selection;
    const summary = await selectionSummary(d.core, s, asked);
    if (summary.ids.length !== asked.length) state.selection = [...summary.ids];
    state.summary = markRaw({ ...summary, of: state.selection });
  }
  /** R-319: at the end of every job (the runner's `after`), the selection read again if that job changed it, by whatever wrote it. */
  const settleSummary = () => (state.summary?.of === state.selection ? undefined : summarize());
  d.afterEveryJob(settleSummary);
  d.onRefresh('the selection', summarize); // and at every refresh, since the tasks may have changed
  /** [CMD-26] Whether Complete / reopen would reopen what is selected (none open): the pane's and the bar's label. */
  const allSelectedDone = computed(() => state.selection.length > 0 && (state.summary?.allDone ?? false));
  /** [UI-122] What the selection's words name: reminders when every task selected is one ([CMD-26]'s label says Dismiss). */
  const selectedKind = computed<TaskKind>(() => state.summary?.kind ?? 'task');
  return { allSelectedDone, selectedKind };
}

export function createSelection(d: SelectionDeps) {
  const { state, navigable } = d;
  const keyFor = (idOrKey: string): string => keyIn(state, navigable.value, idOrKey);
  const selectNow = (idOrKey: string, mode: 'replace' | 'extend' | 'toggle') =>
    selectIn(state, navigable.value, idOrKey, mode);

  /**
   * ADR 055: a click that selects joins the queue, so keys and clicks apply in the order they were
   * made, and a job queued before it keeps acting on what was selected then.
   */
  const select = (idOrKey: string, mode: 'replace' | 'extend' | 'toggle') =>
    d.post(() => selectNow(idOrKey, mode), 'Select');
  /**
   * Selects a task alone and opens its detail pane, at once (inside a job): a row's double-click, the palette's pick (R-77).
   * [UI-85] Opening one task ends the selection mode first (R-287, D81).
   */
  async function openTaskNow(idOrKey: string) {
    if (state.selecting) selectNothing(state);
    selectNow(idOrKey, 'replace');
    // [UI-84] P2: on the phone the list is painted with the row selected before the task's screen and its history entry
    // come, so iOS's back-swipe picture of the list marks this task, not the one opened before
    if (state.phone && !state.detailOpen) await d.painted();
    state.detailOpen = true;
  }
  /** [UI-55] [UI-110] ADR 239: asks the list for a jump to a row, or (null) for its top (`state.listJump`). */
  const jumpList = (to: string | null) => void (state.listJump = { to, n: state.listJump.n + 1 });
  /** A row's double-click, queued like a click (ADR 055). */
  const openRow = (idOrKey: string) => d.post(() => openTaskNow(idOrKey), 'Open the task');
  const { onRowContext, rowMenuReady } = rowContext(d, selectNow);

  /** [UI-74] ↑ ↓ (⇧ to extend) in the task list. */
  function moveSelection(delta: number, extend: boolean) {
    const next = moveCursor(navigable.value, state.activeId, delta);
    if (next !== null) selectNow(next, extend ? 'extend' : 'replace');
  }
  /** [CMD-24] Every task the list shows. */
  const selectAll = () => {
    state.selection = [...new Set(navigable.value.map(taskOfKey))];
    state.chosen = new Map(); // [UI-54] chosen on no row: each task tinted at its first copy, or the cursor's
  };

  const { startSelecting, stopSelecting } = selectionMode(d);

  /**
   * Opens a view, without the quick filter or a selection. A screen in the list's place is its caller's to close
   * first (a key or the palette through `listFirst`, the sidebar through `openFromSidebar`; ADR 127, R-80).
   */
  async function openView(id: string) {
    state.quick = null; // [UI-59] leaving the view clears the quick filter
    state.viewId = id;
    // [UI-83] P2: on the phone the views screen is painted with this view marked before its list and history entry come,
    // so iOS's back-swipe picture of the views screen marks it, not the view opened before (every way: a tap, a key, ⌘1–9)
    if (state.phone && state.phoneBase === 'views') await d.painted();
    state.phoneBase = 'list'; // [UI-83] on the phone, its list over the views screen
    selectNothing(state); // [UI-85] another view ends the selection mode too
    state.activeId = null;
    d.stopCountdowns(); // [UI-17] leaving the view ends every countdown
    await Promise.all([writeLocal(d.localState, LAST_VIEW, id), d.loadOutline()]); // the last view (the account's local state, not carried by a join), written beside the load as before; a failed write reaches the queue
  }

  /** The one task these ids are (the detail pane's), if they are one loaded task. */
  const oneTask = (ids: readonly string[]) => (ids.length === 1 ? state.rows.get(ids[0] as string) : undefined);
  const detailTask = computed(() => oneTask(state.selection));

  const { allSelectedDone, selectedKind } = selectionSummed(d);

  return {
    keyFor,
    selectNow,
    openTaskNow,
    jumpList,
    select,
    openRow,
    onRowContext,
    rowMenuReady,
    moveSelection,
    selectAll,
    startSelecting,
    stopSelecting,
    openView,
    oneTask,
    detailTask,
    allSelectedDone,
    selectedKind,
  };
}
