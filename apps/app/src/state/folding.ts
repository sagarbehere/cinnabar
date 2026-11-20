// [DATA-13] [CMD-55] ADR 188: collapsing and expanding, per view on this device: a task's chevron, ← and →, and *Collapse
// all* / *Expand all*. Each changes a view's fold in memory at once (the view its command was given on, R-327), and keeps that change on this device after
// (`keepFold`, core); the list reads the fold (`loading.ts`).
import { changedFold, foldOf, keepFold, type FoldChange, type FoldMode } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import { besideGroup, firstOfGroup, groupOfKey, shownAncestors, taskOfKey, type ListRow } from '@cinnabar/ui/logic';
import { watch, type ComputedRef } from 'vue';
import type { Target } from '../target';
import type { AppState } from './app-state';
import { reselect, selectNothing as selectNothingIn } from './selection';

export interface FoldingDeps {
  state: AppState;
  localState: LocalState;
  listRows: ComputedRef<ListRow[]>;
  /** The rows' keys the cursor moves over (`loading.ts`). */
  navigable: ComputedRef<readonly string[]>;
}

export function createFolding(d: FoldingDeps) {
  const { state } = d;

  /**
   * [DATA-13] [CMD-55] Changes a view's fold at once (a task, or every task); the promise is the write that keeps it on
   * this device, made only when it changed: that change, so another window's stay (ADR 167, ADR 188).
   */
  function changeFold(view: string, change: FoldChange): Promise<void> {
    const now = foldOf(state.folds, view);
    const next = changedFold(now, change);
    if (next === now) return Promise.resolve();
    state.folds.views.set(view, next);
    return keepFold(d.localState, view, change, state.folds.before);
  }

  /**
   * [DATA-13] Expands or collapses a task's rows at once, in the open view by default (the entry row's and a new task's,
   * which act as keys do on what is open); the promise is the write that keeps it, made only when it changed.
   */
  const setExpanded = (id: string, expanded: boolean, view = state.viewId): Promise<void> => changeFold(view, { task: id, collapsed: !expanded });

  /**
   * [CMD-55] *Collapse all* or *Expand all*. Each selected task it hides (the command's pinned target) gives its place to
   * its nearest parent still shown, once each; the selection mode stays on (R-287), and nothing hidden stays selected.
   * It folds the view it was asked on (R-327); queued behind a switch to another, it leaves that one's selection alone.
   */
  function foldAll(mode: FoldMode, t: Pick<Target, 'active' | 'selection'>, view: string): Promise<void> {
    const kept = changeFold(view, { all: mode });
    if (view !== state.viewId) return kept;
    const activeTask = t.active ? taskOfKey(t.active) : null;
    const shown = new Set(d.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.id] : []))); // once: a lookup a task after (review F2 of fad185b)
    const nearest = shownAncestors(state.outline, shown, activeTask ? [...t.selection, activeTask] : t.selection);
    const selection = [...new Set(t.selection.flatMap((id) => nearest.get(id) ?? []))];
    const active = activeTask ? (nearest.get(activeTask) ?? null) : null;
    const same = selection.length === t.selection.length && selection.every((id, i) => id === t.selection[i]);
    if (same && active === activeTask) return kept; // nothing selected hid, nor the cursor's row (unselected, after a ⌘-click)
    reselect(state, d.navigable.value, selection, active ?? selection[0] ?? null); // a shown active row keeps its key (`keyIn`)
    return kept;
  }

  /**
   * [CMD-55] ADR 212's amendment (b): folds or unfolds `group` (a heading's click), else the selected row's. A selected row
   * the fold hides gives its place to the first task drawn below the group, else the last above it, so a key after it acts
   * on what is shown.
   */
  function foldGroup(folded: boolean, group: string | undefined, t: Pick<Target, 'active'>, view: string): Promise<void> {
    const g = group ?? (t.active ? groupOfKey(t.active) : undefined);
    if (g === undefined) return Promise.resolve();
    const rows = d.listRows.value; // as drawn before the fold
    const kept = changeFold(view, { group: g, folded });
    if (folded && view === state.viewId && t.active && groupOfKey(t.active) === g) { // the pinned row (ADR 055)
      const next = besideGroup(rows, g);
      if (next) selectRow(next);
      else selectNothingIn(state);
    }
    return kept;
  }

  /** [CMD-55] ADR 212's amendment (b): the first task of the next or previous group drawn, from the active row (none: from an end). */
  function toGroup(direction: 1 | -1, t: Pick<Target, 'active'>): void {
    const target = firstOfGroup(d.listRows.value, t.active, direction);
    if (target) selectRow(target);
  }

  /** One row selected, by its key (a parent drawn in several groups: this copy). */
  function selectRow(row: Extract<ListRow, { kind: 'task' }>) {
    state.selection = [row.id];
    state.activeId = row.key;
    state.anchor = row.key;
  }

  /** The UI actions a command calls, for its pinned target (ADR 055): ← and →, and the view's two ([CMD-55]), on its view (R-327). */
  const foldActions = (t: Target) => ({
    setExpanded: (expanded: boolean) => (t.active && t.view ? setExpanded(taskOfKey(t.active), expanded, t.view.id) : undefined),
    foldAll: (mode: FoldMode) => (t.view ? foldAll(mode, t, t.view.id) : undefined),
    foldGroup: (folded: boolean, group?: string) => (t.view ? foldGroup(folded, group, t, t.view.id) : undefined),
    toGroup: (direction: 1 | -1) => toGroup(direction, t),
  });

  /** [CMD-55] ADR 212's amendment (b): a task made or dropped into a folded group unfolds it, as a new subtask opens its parent. */
  const unfoldGroup = (group: string, view = state.viewId): Promise<void> => changeFold(view, { group, folded: false });
  // the entry row opened in a folded group (⌘N landing there, N beside a task of it): the group opens with it
  watch(() => state.entry?.group, (group) => void (group === undefined ? undefined : unfoldGroup(group)), { flush: 'sync' });

  return { setExpanded, foldActions, unfoldGroup };
}
