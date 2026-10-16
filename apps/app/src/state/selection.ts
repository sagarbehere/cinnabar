// The task list's selection and the open view (ADR 112): which rows are selected, the cursor and
// the anchor a ⇧ extends from ([UI-74]), and opening a view, which starts it with nothing selected.
import type { TaskRow } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { extendRange, moveCursor, taskOfKey } from '@cinnabar/ui/logic';
import { computed, type ComputedRef } from 'vue';
import type { Runner } from '../runner';
import { listFirst } from '../screen-keys';
import type { AppState } from './app-state';

export interface SelectionDeps {
  state: AppState;
  /** The row keys the list draws, in order ([FILT-14]: a parent can have one in several date groups). */
  navigable: ComputedRef<string[]>;
  post: Runner['post'];
  localState: LocalState;
  loadOutline: () => Promise<void>;
  /** [UI-17] Ends every countdown. */
  stopCountdowns: () => void;
  /** [CMD-51] Closes the screen in the list's place. */
  closeScreen: () => void;
}

export function createSelection(d: SelectionDeps) {
  const { state, navigable } = d;

  /**
   * The row key for a task id or key ([FILT-14]: a parent can have a row in several date groups):
   * the key itself, the active row if it's a copy of that task, else the task's first row.
   */
  function keyFor(idOrKey: string): string {
    const keys = navigable.value;
    if (keys.includes(idOrKey)) return idOrKey;
    if (state.activeId && taskOfKey(state.activeId) === idOrKey) return state.activeId;
    return keys.find((k) => taskOfKey(k) === idOrKey) ?? idOrKey;
  }

  /** Selects a row by key (or a task by id), inside a job; the selection itself holds task ids. */
  function selectNow(idOrKey: string, mode: 'replace' | 'extend' | 'toggle') {
    const key = keyFor(idOrKey);
    state.activeId = key;
    const id = taskOfKey(key);
    if (mode === 'toggle') state.selection = state.selection.includes(id) ? state.selection.filter((x) => x !== id) : [...state.selection, id];
    else if (mode === 'extend' && state.anchor) state.selection = [...new Set(extendRange(navigable.value, state.anchor, key).map(taskOfKey))];
    else {
      state.selection = [id];
      state.anchor = key;
    }
  }

  /**
   * ADR 055: a click that selects joins the queue, so keys and clicks apply in the order they were
   * made, and a job queued before it keeps acting on what was selected then.
   */
  const select = (idOrKey: string, mode: 'replace' | 'extend' | 'toggle') => d.post(() => selectNow(idOrKey, mode), 'Select');
  /** Selects a task alone and opens its detail pane, at once (inside a job): a row's double-click, the palette's pick (R-77). */
  function openTaskNow(idOrKey: string) {
    selectNow(idOrKey, 'replace');
    state.detailOpen = true;
  }
  /** A row's double-click, queued like a click (ADR 055). */
  const openRow = (idOrKey: string) => d.post(() => openTaskNow(idOrKey), 'Open the task');
  /** [UI-50] A right-click selects the row, unless it's already part of the selection; queued like a click (ADR 055). */
  const onRowContext = (key: string) => d.post(() => {
    if (!state.selection.includes(taskOfKey(key))) selectNow(key, 'replace');
    else state.activeId = key;
  }, 'Select');
  /** A drag's tasks, selected when it ends (ADR 055). */
  const selectTasks = (ids: string[]) => d.post(() => (state.selection = ids), 'Select');

  /** [UI-74] ↑ ↓ (⇧ to extend) in the task list. */
  function moveSelection(delta: number, extend: boolean) {
    const next = moveCursor(navigable.value, state.activeId, delta);
    if (next !== null) selectNow(next, extend ? 'extend' : 'replace');
  }
  /** [CMD-24] Every task the list shows. */
  const selectAll = () => void (state.selection = [...new Set(navigable.value.map(taskOfKey))]);

  /** Opens a view: in the list's place ([CMD-51]), without the quick filter or a selection. */
  async function selectView(id: string) {
    if (listFirst(state.screen, undefined, 'control')) d.closeScreen(); // [CMD-51]
    state.quick = null; // [UI-59] leaving the view clears the quick filter
    state.viewId = id;
    state.selection = [];
    state.activeId = null;
    state.anchor = null;
    d.stopCountdowns(); // [UI-17] leaving the view ends every countdown
    await Promise.all([d.localState.set('lastView', id), d.loadOutline()]); // the last view (this device's), written beside the load as before; a failed write reaches the queue
  }

  /** The one task these ids are (the detail pane's), if they are one loaded task. */
  const oneTask = (ids: readonly string[]) => (ids.length === 1 ? state.rows.get(ids[0] as string) : undefined);
  /** The loaded rows of these tasks (one or several). */
  const rowsOf = (ids: readonly string[]): TaskRow[] => ids.flatMap((id) => { const r = state.rows.get(id); return r ? [r] : []; });
  const detailTask = computed(() => oneTask(state.selection));
  const selectedRows = computed(() => rowsOf(state.selection));

  return { keyFor, selectNow, openTaskNow, select, openRow, onRowContext, selectTasks, moveSelection, selectAll, selectView, oneTask, rowsOf, detailTask, selectedRows };
}
