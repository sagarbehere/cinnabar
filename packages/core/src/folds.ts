// [DATA-13] [CMD-55] ADR 188: what is collapsed, per view, on this device: a mode and the rows that differ from it, each by
// its fold key (`foldKey`), so collapsing every task of a view keeps two values, never a list of its tasks. Read once at the start (`readFolds`);
// a row asks one lookup (`isFolded`).
import type { LocalState } from '@cinnabar/storage/adapter';
import { localValue, readLocal, updateLocal } from './local-value';
import type { OutlineItem } from './display';

/**
 * [DATA-13] The tasks collapsed in every view, as kept before ADR 188: read, never written now, as the tasks collapsed
 * under `expanded` in a view with no fold of its own.
 */
export const COLLAPSED = localValue<readonly string[]>('collapsed', 'account', (v) =>
  Array.isArray(v) && v.every((id) => typeof id === 'string') ? v : undefined,
);

/** A view's tasks are expanded unless collapsed one by one, or collapsed unless opened one by one. */
export type FoldMode = 'expanded' | 'collapsed';
/**
 * One view's: its mode and the rows that differ from it, by fold key; [VIEW-18] ADR 212's amendment (b): its groups' mode and the
 * groups (their values: a day, an option's id, '' for "No value") that differ from it, apart from the tasks', so a view
 * whose tasks were collapsed before groups folded opens with its groups open.
 */
export interface ViewFold {
  mode: FoldMode;
  except: ReadonlySet<string>;
  groupMode: FoldMode;
  groups: ReadonlySet<string>;
}
/** Every view's kept, and the list kept before ADR 188 (the tasks collapsed in every view) for a view with none. */
export interface Folds {
  views: ReadonlyMap<string, ViewFold>;
  before: ReadonlySet<string>;
}

type StoredFold = { mode: FoldMode; except: string[]; groupMode?: FoldMode; groups?: string[] };
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string');
const isMode = (v: unknown): v is FoldMode => v === 'expanded' || v === 'collapsed';
/** A view's kept fold; its groups' part read apart (kept before groups folded, or another version's: open). */
const storedFold = (v: unknown): StoredFold | undefined => {
  const f = v as Partial<StoredFold> | null;
  if (!f || !isMode(f.mode) || !isIds(f.except)) return undefined;
  const groups = isMode(f.groupMode) && isIds(f.groups) ? { groupMode: f.groupMode, groups: f.groups } : {};
  return { mode: f.mode, except: f.except, ...groups };
};
/** The fold a stored one reads as. */
const viewFoldOf = (f: StoredFold): ViewFold => ({
  mode: f.mode,
  except: new Set(f.except),
  groupMode: f.groupMode ?? 'expanded',
  groups: new Set(f.groups ?? []),
});
/** A view with nothing kept: the list kept before as its tasks collapsed, its groups open. */
const unkept = (before: ReadonlySet<string>): ViewFold => ({
  mode: 'expanded',
  except: before,
  groupMode: 'expanded',
  groups: new Set(),
});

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
    views: new Map(Object.entries(kept ?? {}).map(([view, f]) => [view, viewFoldOf(f)])),
    before: new Set(before ?? []),
  };
}

/** A view's fold: its own, or the list kept before as its tasks collapsed under `expanded`. */
export const foldOf = (folds: Folds, viewId: string): ViewFold => folds.views.get(viewId) ?? unkept(folds.before);

/**
 * [CMD-55] ADR 212's amendment of 2026-11-23, decision 15 as built: the key a row's fold is kept by. A dimmed copy drawn for
 * context in a group (a parent above its matching subtasks there): its id and the group's value, `<id>@<group>`, so each
 * copy folds alone. A task's own row: its id, wherever it is drawn, so its fold follows it to another group, and folds
 * kept before read as they did.
 */
export const foldKey = (item: Pick<OutlineItem, 'id' | 'dimmed'>, group?: string): string =>
  item.dimmed && group !== undefined ? `${item.id}@${group}` : item.id;

/** [CMD-55] Whether a row's subtasks are hidden in a view with this fold: one lookup a row, by its `foldKey`. */
export const isFolded = (fold: ViewFold, key: string): boolean => (fold.mode === 'collapsed') !== fold.except.has(key);

/** [VIEW-18] ADR 212's amendment (b): whether the group `value` is folded (its rows not drawn) in a view with this fold. */
export const isGroupFolded = (fold: ViewFold, value: string): boolean =>
  (fold.groupMode === 'collapsed') !== fold.groups.has(value);

/** The fold with the row of fold key `key` collapsed or opened: an exception added or taken away; the same fold when nothing changes. */
function folded(fold: ViewFold, key: string, collapsed: boolean): ViewFold {
  if (isFolded(fold, key) === collapsed) return fold;
  return { ...fold, except: toggled(fold.except, key) };
}

/** A set with `id` added, or taken away when it holds it. */
function toggled(ids: ReadonlySet<string>, id: string): Set<string> {
  const out = new Set(ids);
  if (out.has(id)) out.delete(id);
  else out.add(id);
  return out;
}

/** [VIEW-18] The fold with the group `value` folded or unfolded. The same fold when nothing changes. */
const groupFolded = (fold: ViewFold, value: string, folded: boolean): ViewFold =>
  isGroupFolded(fold, value) === folded ? fold : { ...fold, groups: toggled(fold.groups, value) };

/** [CMD-55] *Collapse all* or *Expand all*: the mode, with no exceptions, every group's too (ADR 212's amendment (b)). */
const foldedAll = (mode: FoldMode): ViewFold => ({ mode, except: new Set(), groupMode: mode, groups: new Set() });

/**
 * A change to one view's fold: a row collapsed or opened (by its key, `isFolded`), a group folded or unfolded, or every
 * task and group ([CMD-55]).
 */
export type FoldChange = { row: string; collapsed: boolean } | { group: string; folded: boolean } | { all: FoldMode };
/** The fold after `change`: the same fold when it changes nothing. */
export const changedFold = (fold: ViewFold, change: FoldChange): ViewFold => {
  if ('row' in change) return folded(fold, change.row, change.collapsed);
  if ('group' in change) return groupFolded(fold, change.group, change.folded);
  const already =
    fold.mode === change.all && fold.except.size === 0 && fold.groupMode === change.all && fold.groups.size === 0;
  return already ? fold : foldedAll(change.all); // already so: the same fold
};

/**
 * [DATA-13] Keeps a change to `viewId`'s fold on this device: applied to the view's fold as kept now (`before`, the old
 * list, for a view with none), under the windows' lock, never a window's whole fold, so another window's change to
 * this view or another stays (ADR 167). Writes only when it changes what is kept.
 */
export const keepFold = (
  local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>,
  viewId: string,
  change: FoldChange,
  before: ReadonlySet<string>,
): Promise<void> =>
  updateLocal(local, VIEW_FOLDS, (kept) => {
    const stored = kept?.[viewId];
    const now: ViewFold = stored ? viewFoldOf(stored) : unkept(before);
    const next = changedFold(now, change);
    if (next === now) return { answer: undefined }; // nothing changes: nothing written, a view with nothing kept included
    return {
      keep: {
        ...kept,
        [viewId]: {
          mode: next.mode,
          except: [...next.except].sort(),
          groupMode: next.groupMode,
          groups: [...next.groups].sort(),
        },
      },
      answer: undefined,
    };
  });
