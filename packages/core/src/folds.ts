// [DATA-13] [CMD-55] ADR 188: what is collapsed, per view, on this device: a mode and the tasks that differ from it, so
// collapsing every task of a view keeps two values, never a list of its tasks. Read once at the start (`readFolds`);
// a row asks one lookup (`isFolded`).
import type { LocalState } from '@cinnabar/storage/adapter';
import { localValue, readLocal, updateLocal } from './local-value';

/**
 * [DATA-13] The tasks collapsed in every view, as kept before ADR 188: read, never written now, as the tasks collapsed
 * under `expanded` in a view with no fold of its own.
 */
export const COLLAPSED = localValue<readonly string[]>('collapsed', 'account', (v) => (Array.isArray(v) && v.every((id) => typeof id === 'string') ? v : undefined));

/** A view's tasks are expanded unless collapsed one by one, or collapsed unless opened one by one. */
export type FoldMode = 'expanded' | 'collapsed';
/** One view's: its mode and the tasks that differ from it. */
export interface ViewFold { mode: FoldMode; except: ReadonlySet<string> }
/** Every view's kept, and the list kept before ADR 188 (the tasks collapsed in every view) for a view with none. */
export interface Folds { views: ReadonlyMap<string, ViewFold>; before: ReadonlySet<string> }

type StoredFold = { mode: FoldMode; except: string[] };
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string');
const storedFold = (v: unknown): StoredFold | undefined => {
  const f = v as Partial<StoredFold> | null;
  return f && (f.mode === 'expanded' || f.mode === 'collapsed') && isIds(f.except) ? { mode: f.mode, except: f.except } : undefined;
};

/**
 * [DATA-13] Every view's fold, kept on this device for this account. Its reader keeps each view's that reads and
 * drops one that doesn't (§4 rule 3: another version's or a damaged entry is that view's alone).
 */
export const VIEW_FOLDS = localValue<Readonly<Record<string, StoredFold>>>('viewFolds', 'account', (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, StoredFold> = {};
  for (const [view, f] of Object.entries(v)) {
    const read = storedFold(f);
    if (read) out[view] = read;
  }
  return out;
});

/** [DATA-13] Every view's fold, read once as the app starts: what is kept, and the list kept before for a view with none. */
export async function readFolds(local: Pick<LocalState, 'get'>): Promise<Folds> {
  const [kept, before] = await Promise.all([readLocal(local, VIEW_FOLDS), readLocal(local, COLLAPSED)]);
  return {
    views: new Map(Object.entries(kept ?? {}).map(([view, f]) => [view, { mode: f.mode, except: new Set(f.except) }])),
    before: new Set(before ?? []),
  };
}

/** A view's fold: its own, or the list kept before as its tasks collapsed under `expanded`. */
export const foldOf = (folds: Folds, viewId: string): ViewFold => folds.views.get(viewId) ?? { mode: 'expanded', except: folds.before };

/** [CMD-55] Whether `taskId`'s subtasks are hidden in a view with this fold: one lookup a row. */
export const isFolded = (fold: ViewFold, taskId: string): boolean => (fold.mode === 'collapsed') !== fold.except.has(taskId);

/** The fold with `taskId` collapsed or opened: an exception added or taken away. The same fold when nothing changes. */
function folded(fold: ViewFold, taskId: string, collapsed: boolean): ViewFold {
  if (isFolded(fold, taskId) === collapsed) return fold;
  const except = new Set(fold.except);
  if (except.has(taskId)) except.delete(taskId);
  else except.add(taskId);
  return { mode: fold.mode, except };
}

/** [CMD-55] *Collapse all* or *Expand all*: the mode, with no exceptions. */
const foldedAll = (mode: FoldMode): ViewFold => ({ mode, except: new Set() });

/** A change to one view's fold: a task collapsed or opened, or every task ([CMD-55]). */
export type FoldChange = { task: string; collapsed: boolean } | { all: FoldMode };
/** The fold after `change`: the same fold when it changes nothing. */
export const changedFold = (fold: ViewFold, change: FoldChange): ViewFold => {
  if (!('all' in change)) return folded(fold, change.task, change.collapsed);
  return fold.mode === change.all && fold.except.size === 0 ? fold : foldedAll(change.all); // already so: the same fold
};

/**
 * [DATA-13] Keeps a change to `viewId`'s fold on this device: applied to the view's fold as kept now (`before`, the old
 * list, for a view with none), under the windows' lock, never a window's whole fold, so another window's change to
 * this view or another stays (ADR 167). Writes only when it changes what is kept.
 */
export const keepFold = (local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>, viewId: string, change: FoldChange, before: ReadonlySet<string>): Promise<void> =>
  updateLocal(local, VIEW_FOLDS, (kept) => {
    const stored = kept?.[viewId];
    const now: ViewFold = stored ? { mode: stored.mode, except: new Set(stored.except) } : { mode: 'expanded', except: before };
    const next = changedFold(now, change);
    if (next === now) return { answer: undefined }; // nothing changes: nothing written, a view with nothing kept included
    return { keep: { ...kept, [viewId]: { mode: next.mode, except: [...next.except].sort() } }, answer: undefined };
  });
