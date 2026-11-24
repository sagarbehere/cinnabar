// [DATA-13] [CMD-55] ADR 188: collapsing and expanding, per view on this device: a task's chevron, ← and →, and *Collapse
// all* / *Expand all*. Each changes a view's fold in memory at once (the view its command was given on, R-327), and keeps that change on this device after
// (`keepFold`, core); the list reads the fold (`loading.ts`).
import { changedFold, foldOf, keepFold, type FoldChange, type FoldMode } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import {
  besideGroup,
  firstOfGroup,
  foldedGroupAbove,
  groupOfKey,
  shownAncestors,
  taskOfKey,
  type ListRow,
} from '@cinnabar/ui/logic';
import type { ComputedRef } from 'vue';
import type { Target } from '../target';
import type { AppState } from './app-state';
import { reselect, selectIn } from './selection';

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
   * [DATA-13] Expands or collapses at once what a fold key names (ui's `foldKeyOf`: a task's own rows, or one dimmed copy
   * of it in a group, ADR 212's amendment of 2026-11-23), in the open view by default; the promise is the write that
   * keeps it, made only when it changed.
   */
  const setExpanded = (fold: string, expanded: boolean, view = state.viewId): Promise<void> =>
    changeFold(view, { row: fold, collapsed: !expanded });

  const { openParent, openParentIn, foldOfRow } = foldKeys(d.listRows, setExpanded);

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
   * [CMD-55] ADR 212's amendment (b): folds or unfolds `group` (a heading's click), else the pinned row's group, or, unfolding,
   * the nearest folded group above the pinned row (point 12). What the fold
   * hides leaves the selection (review F2 of aa39520), the rest stays; the cursor on a hidden row moves to the first task
   * drawn below the group, else the last above it, selected too when nothing else is, and the phone's selection mode
   * stays on (R-287), as *Collapse all* does.
   */
  function foldGroup(
    folded: boolean,
    group: string | undefined,
    t: Pick<Target, 'active' | 'selection'>,
    view: string,
  ): Promise<void> {
    // [CMD-55] a key's: fold the pinned row's group; unfold the nearest folded one above it (ADR 212 point 12)
    const g =
      group ?? (folded ? (t.active ? groupOfKey(t.active) : undefined) : foldedGroupAbove(d.listRows.value, t.active));
    if (g === undefined) return Promise.resolve();
    const before = d.listRows.value; // as drawn before the fold
    const kept = changeFold(view, { group: g, folded });
    if (!folded || view !== state.viewId) return kept;
    const after = selectionAfterFold(t, g, { before, now: d.listRows.value, selecting: state.selecting });
    if (after) reselect(state, d.navigable.value, after.ids, after.active);
    return kept;
  }

  /** [CMD-55] ADR 212's amendment (b): the cursor to the next or previous group's first task, as ↓ moves it (review F1 of aa39520: the selection mode keeps its picks). */
  function toGroup(direction: 1 | -1, t: Pick<Target, 'active'>): void {
    const target = firstOfGroup(d.listRows.value, t.active, direction);
    if (target) selectIn(state, d.navigable.value, target.key, 'replace');
  }

  /** The UI actions a command calls, for its pinned target (ADR 055): ← and →, and the view's two ([CMD-55]), on its view (R-327). */
  const foldActions = (t: Target) => ({
    setExpanded: (expanded: boolean) =>
      t.active && t.view ? setExpanded(foldOfRow(t.active), expanded, t.view.id) : undefined, // the cursor's row
    foldAll: (mode: FoldMode) => (t.view ? foldAll(mode, t, t.view.id) : undefined),
    foldGroup: (folded: boolean, group?: string) => (t.view ? foldGroup(folded, group, t, t.view.id) : undefined),
    toGroup: (direction: 1 | -1) => toGroup(direction, t),
  });

  /** [CMD-55] ADR 212's amendment (b): a task made or dropped into a folded group unfolds it, as a new subtask opens its parent. */
  const unfoldGroup = (group: string, view = state.viewId): Promise<void> => changeFold(view, { group, folded: false });

  return { setExpanded, openParent, openParentIn, foldActions, unfoldGroup };
}

/**
 * [CMD-55] What a group's fold leaves selected (none when it changes nothing): the tasks still drawn (`now`; one drawn in
 * another group too stays), and the cursor, on a row the fold hid, on the task beside the group as drawn `before`, also
 * selected when nothing else is and the phone's selection mode is off (review F2 of aa39520).
 */
function selectionAfterFold(
  t: Pick<Target, 'active' | 'selection'>,
  g: string,
  rows: { before: readonly ListRow[]; now: readonly ListRow[]; selecting: boolean },
) {
  const shown = new Set(rows.now.flatMap((r) => (r.kind === 'task' ? [r.id] : []))); // once (ADR 186)
  const selection = t.selection.filter((id) => shown.has(id));
  const activeHidden = t.active !== null && groupOfKey(t.active) === g;
  if (!activeHidden && selection.length === t.selection.length) return null;
  const next = activeHidden ? besideGroup(rows.before, g) : undefined;
  const ids = selection.length > 0 || rows.selecting || !next ? selection : [next.id];
  return { ids, active: activeHidden ? (next?.key ?? null) : t.active };
}

type TaskRow = Extract<ListRow, { kind: 'task' }>;

/**
 * [CMD-55] [CMD-19] What a row's fold key is, from the drawn rows (ui's `foldKeyOf`, ADR 212's amendment of 2026-11-23):
 * the cursor's or a chevron's row, and a parent opened to show a new subtask.
 */
function foldKeys(listRows: ComputedRef<ListRow[]>, setExpanded: (fold: string, expanded: boolean) => Promise<void>) {
  /** The fold keys of the drawn rows of task `id` that `match`, else the task's own (a row not drawn folds as its task). */
  const foldsOf = (id: string, match: (r: TaskRow) => boolean): string[] => {
    const folds = listRows.value.flatMap((r) => (r.kind === 'task' && r.id === id && match(r) ? [r.fold] : []));
    return folds.length ? [...new Set(folds)] : [id];
  };
  const openAll = (folds: readonly string[]) =>
    Promise.all(folds.map((fold) => setExpanded(fold, true))).then(() => undefined);

  /** [CMD-19] A parent opened to show a new subtask made elsewhere than the entry row: its own rows and every copy drawn. */
  const openParent = (id: string): Promise<void> => openAll([...new Set([id, ...foldsOf(id, () => true)])]);

  /** [CMD-19] The entry row's parent opened: its row in the entry's group (a dimmed copy there folds alone). */
  const openParentIn = (id: string, group: string | undefined): Promise<void> =>
    openAll(foldsOf(id, (r) => groupOfKey(r.key) === group));

  /** The fold key of the row `key` (a chevron's, the cursor's); its task's when it isn't drawn. */
  const foldOfRow = (key: string): string =>
    listRows.value.find((r): r is TaskRow => r.kind === 'task' && r.key === key)?.fold ?? taskOfKey(key);

  return { openParent, openParentIn, foldOfRow };
}
