// [DATA-13] [CMD-55] ADR 188: collapsing and expanding, per view on this device: a task's chevron, ← and →, and *Collapse
// all* / *Expand all*. Each changes the open view's fold in memory at once, and keeps that change on this device after
// (`keepFold`, core); the list reads the fold (`loading.ts`).
import { changedFold, foldOf, keepFold, type FoldChange, type FoldMode } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import { shownAncestor, taskOfKey, taskShown, type ListRow } from '@cinnabar/ui/logic';
import type { ComputedRef } from 'vue';
import type { Target } from '../target';
import type { AppState } from './app-state';

export interface FoldingDeps {
  state: AppState;
  localState: LocalState;
  listRows: ComputedRef<ListRow[]>;
  selectNow: (idOrKey: string, mode: 'replace') => void;
}

export function createFolding(d: FoldingDeps) {
  const { state } = d;

  /**
   * [DATA-13] [CMD-55] Changes the open view's fold at once (a task, or every task); the promise is the write that keeps
   * it on this device, made only when it changed: that change, so another window's stay (ADR 167, ADR 188).
   */
  function changeFold(change: FoldChange): Promise<void> {
    const view = state.viewId;
    const now = foldOf(state.folds, view);
    const next = changedFold(now, change);
    if (next === now) return Promise.resolve();
    state.folds.views.set(view, next);
    return keepFold(d.localState, view, change, state.folds.before);
  }

  /** [DATA-13] Expands or collapses a task's rows at once; the promise is the write that keeps it, made only when it changed. */
  const setExpanded = (id: string, expanded: boolean): Promise<void> => changeFold({ task: id, collapsed: !expanded });

  /** [CMD-55] *Collapse all* or *Expand all*; the active task, if it hides, gives its place to its nearest parent still shown. */
  function foldAll(mode: FoldMode, active: string | null): Promise<void> {
    const kept = changeFold({ all: mode });
    const was = active ? taskOfKey(active) : null;
    const id = was && shownAncestor(state.outline, (x) => taskShown(d.listRows.value, x), was);
    if (id && id !== was) d.selectNow(id, 'replace');
    return kept;
  }

  /** The UI actions a command calls, for its pinned target (ADR 055): ← and →, and the view's two ([CMD-55]). */
  const foldActions = (t: Target) => ({
    setExpanded: (expanded: boolean) => (t.active ? setExpanded(taskOfKey(t.active), expanded) : undefined),
    foldAll: (mode: FoldMode) => foldAll(mode, t.active),
  });

  return { setExpanded, foldActions };
}
