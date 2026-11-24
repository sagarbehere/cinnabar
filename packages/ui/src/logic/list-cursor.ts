// The one list cursor (R-27, ADR 068 decisions 6–7): where ↑ ↓ go in a list, and what is selected
// when the selected item leaves it ([UI-74]). The task list, the Trash and the Settings lists all
// move and reconcile through it; each keeps only which items it lists and how it shows them.
import { taskOfKey } from './rows';

/**
 * [UI-54] ADR 212's amendment of 2026-11-23, decision 16: the rows a selection tints, by key, one for each selected task
 * among `keys` (the drawn rows'): the copy it was chosen on (`chosen`), else the cursor's row when it is that task's, else
 * its first copy drawn. A task drawn once is tinted there.
 */
export function tintedKeys(
  keys: readonly string[],
  selection: readonly string[],
  chosen: ReadonlyMap<string, string>,
  active: string | null,
): Set<string> {
  const selected = new Set(selection);
  const copies = new Map<string, string[]>();
  for (const key of keys) {
    const id = taskOfKey(key);
    if (!selected.has(id)) continue;
    const drawn = copies.get(id);
    if (drawn) drawn.push(key);
    else copies.set(id, [key]);
  }
  const out = new Set<string>();
  for (const [id, drawn] of copies) {
    const at = [chosen.get(id), active].find((k): k is string => k != null && drawn.includes(k));
    out.add(at ?? drawn[0]!);
  }
  return out;
}

/**
 * [UI-74] Where `↑` (`delta` -1) or `↓` (+1) goes from `at`: one item on, stopping at the ends.
 * From nothing (or an item no longer listed), `↓` goes to the first item and `↑` to the last.
 */
export function moveCursor(items: readonly string[], at: string | null, delta: number): string | null {
  if (!items.length) return null;
  const i = at === null ? -1 : items.indexOf(at);
  if (i === -1) return (delta > 0 ? items[0] : items.at(-1)) ?? null;
  return items[Math.max(0, Math.min(items.length - 1, i + delta))] ?? null;
}

/**
 * [UI-74] The item that takes `gone`'s place: the next one of `before` still in `after`, else the
 * previous one; null when none is left, or when `gone` wasn't in `before`.
 */
export function successor(before: readonly string[], after: readonly string[], gone: string): string | null {
  const i = before.indexOf(gone);
  if (i === -1) return null;
  const now = new Set(after);
  return (
    before.slice(i + 1).find((x) => now.has(x)) ??
    before
      .slice(0, i)
      .reverse()
      .find((x) => now.has(x)) ??
    null
  );
}

/**
 * [UI-74] The selection after the list changed from `before` to `after`: kept while its item is
 * listed, else the item that took its place. Nothing selected, or an item the list never had (a
 * stale id), gives nothing: the Trash starts that way until ↑ or ↓.
 */
export function reconcile(before: readonly string[], after: readonly string[], selected: string | null): string | null {
  if (selected === null || after.includes(selected)) return selected;
  return successor(before, after, selected);
}

/** [UI-74] A Settings list's selection: as `reconcile`, but never nothing while the list has items, so it opens on its first. */
export const reconcileOrFirst = (
  before: readonly string[],
  after: readonly string[],
  selected: string | null,
): string | null => reconcile(before, after, selected) ?? after[0] ?? null;

/** [UI-74] The items from `anchor` to `to`, in list order: a `⇧↑ ⇧↓` extension. Without an anchor, `to` alone. */
export function extendRange(items: readonly string[], anchor: string | null, to: string): string[] {
  const [a, b] = [anchor === null ? -1 : items.indexOf(anchor), items.indexOf(to)].sort((x, y) => x - y) as [
    number,
    number,
  ];
  return a >= 0 ? items.slice(a, b + 1) : [to];
}

/** What changes when rows leave the task list: nothing, or the selection, the detail pane and the cursor. */
export type ListFollow = null | {
  selection: string[];
  closeDetail: boolean;
  /** `keep`, or the row the cursor moves to (null: none left), and whether it becomes the selection. */
  cursor: 'keep' | { to: string | null; select: boolean };
};

/**
 * [UI-48] [UI-74] The task list's reconcile, for its several selected tasks and its cursor: selected
 * tasks that left the list leave the selection and close the detail pane; the cursor moves to the
 * row that took their place: its task's row in another group, else the next row, else the previous.
 * Tasks that weren't in the list (opened from the palette) are left alone. `before` and `after` are
 * the list's row keys.
 */
export function followRows(
  before: readonly string[],
  after: readonly string[],
  selection: readonly string[],
  cursor: string | null,
): ListFollow {
  const now = new Set(after);
  const tasksNow = new Set(after.map(taskOfKey));
  const tasksBefore = new Set(before.map(taskOfKey)); // P1: sets, never a scan of the list for each task selected
  const leaving = new Set(selection.filter((id) => !tasksNow.has(id) && tasksBefore.has(id)));
  const cursorGone = cursor !== null && !now.has(cursor) && before.includes(cursor);
  if (!leaving.size && !cursorGone) return null;
  const kept = selection.filter((id) => !leaving.has(id));
  const follow = (c: 'keep' | { to: string | null; select: boolean }) => ({
    selection: kept,
    closeDetail: leaving.size > 0,
    cursor: c,
  });
  // The cursor's task is still in the list, in another row (e.g. it moved to another date group).
  const same = cursorGone ? after.find((k) => taskOfKey(k) === taskOfKey(cursor)) : undefined;
  if (same) return follow({ to: same, select: false });
  if (!cursorGone && kept.length) return follow('keep');
  const [firstLeaving] = leaving; // in the selection's order
  const from = cursorGone ? cursor : (before.find((k) => taskOfKey(k) === firstLeaving) as string);
  const next = successor(before, after, from);
  return follow({ to: next, select: next !== null && !kept.length });
}

/** A list whose one selected item lives elsewhere (the store's state): what it lists, what is selected, and how to select. */
export interface CursorList {
  items: () => readonly string[];
  selected: () => string | null;
  /**
   * Selects an item (null: none), with whatever its panel loads. `followed`: the same item under its new name (a rename
   * `renaming` announced), not another one that took its place.
   */
  choose: (id: string | null, followed: boolean) => unknown;
}

/**
 * [UI-74] The cursor of a Settings list (Views, Tags, Properties): `settle` after the list changed
 * or opened keeps the selected item, else the one that took its place, else the first; `move` is
 * ↑ ↓. Each returns whether the selection changed, after `choose` has run. `renaming` is for a list
 * whose items are their names (tags, R-277): until its `done`, a settle that finds the selected
 * item gone under its old name and listed under its new one follows it.
 */
export function listCursor(l: CursorList) {
  let shown: readonly string[] = [];
  let renames: readonly { from: string; to: string }[] = []; // each until its own `done`: two queued for one item, both followed
  const to = async (next: string | null, followed = false) => {
    if (next === l.selected()) return false;
    await l.choose(next, followed);
    return true;
  };
  return {
    settle: () => {
      const [before, after, selected] = [shown, l.items(), l.selected()];
      shown = after;
      const renamed =
        selected !== null && !after.includes(selected)
          ? renames.find((r) => r.from === selected && after.includes(r.to))
          : undefined;
      if (renamed) return to(renamed.to, true);
      return to(reconcileOrFirst(before, after, selected));
    },
    /** A rename of `from` to `to` starts; the returned `done` when it has ended, whether it worked or not. */
    renaming: (from: string, to: string) => {
      const mine = { from, to };
      renames = [...renames, mine];
      return () => void (renames = renames.filter((r) => r !== mine));
    },
    move: (delta: number) => {
      const next = moveCursor(l.items(), l.selected(), delta);
      return next === null ? Promise.resolve(false) : to(next);
    },
  };
}
