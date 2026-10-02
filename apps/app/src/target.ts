// What a command acts on, pinned when its job is queued (ADR 055): the selection, the active row,
// the open view and the Trash's row. A job never reads them from the live state when its turn comes,
// except a key, which acts on what the keys before it left (`runKey`, the entry row).
import type { View } from '@cinnabar/core';

export interface Target {
  /** Selected task ids, in list order; none while the Trash is open ([CMD-32]). */
  readonly selection: readonly string[];
  /** The active row's key ([FILT-14]: a task can have a row in several date groups), or a task id. */
  readonly active: string | null;
  readonly view: View | undefined;
  /** [CMD-32] Present while the Trash is open: its selected row. */
  readonly trash: { readonly selected: string | null } | undefined;
}

/** The live state a target is copied from. */
export interface LiveSelection {
  readonly screen: string;
  readonly selection: readonly string[];
  readonly activeId: string | null;
  readonly trash: { readonly selected: string | null };
}

/** A copy of what a command would act on now: later changes to the live state don't reach it. */
export function pinTarget(live: LiveSelection, view: View | undefined): Target {
  const inTrash = live.screen === 'trash';
  return {
    selection: inTrash ? [] : [...live.selection],
    active: live.activeId,
    view,
    trash: inTrash ? { selected: live.trash.selected } : undefined,
  };
}

/**
 * The target of something that belongs to these rows (a pane, a row's checkbox or chevron, a drag):
 * row keys or task ids, and `taskOf` the row key's task (ui's `taskOfKey`).
 */
export function onRows(base: Target, keys: readonly string[], taskOf: (key: string) => string): Target {
  return { ...base, selection: [...new Set(keys.map(taskOf))], active: keys[0] ?? null };
}

/** [CMD-32] The target of a Trash button: its row. */
export function onTrashRow(base: Target, id: string): Target {
  return { ...base, selection: [], trash: { selected: id } };
}

/** The target of a view's own action (pin, reset, delete): that view, and no tasks. */
export function onView(view: View): Target {
  return { selection: [], active: null, view, trash: undefined };
}
