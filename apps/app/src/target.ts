// What a command acts on, pinned when its job is queued (ADR 055): the selection, the active row,
// the open view, the list's rows as drawn (ADR 166) and the Trash's row. A job never reads them from the live state when its turn comes,
// except a key, which acts on what the keys before it left (`runKey`, the entry row).
import type { DrawnRow, View } from '@cinnabar/core';
import type { Shown } from './screen-keys';

export interface Target {
  /** Selected task ids, in list order; none while a screen replaces the list ([CMD-32], [CMD-51]). */
  readonly selection: readonly string[];
  /** The active row's key ([FILT-14]: a task can have a row in several date groups), or a task id. */
  readonly active: string | null;
  readonly view: View | undefined;
  /** [CMD-62] ADR 218 decision 9: the sidebar group a menu or Settings → Views names; undefined, the view's own group is meant. */
  readonly group: string | undefined;
  /** [CMD-62] Where *Move … up* and *down* count neighbours: the sidebar, or Settings → Views' list. */
  readonly arranging: 'sidebar' | 'settings';
  /** [CMD-08] The list's rows as drawn (ADR 166), pinned by reference: the computed array is replaced, never changed; undefined without the list. */
  readonly drawn: readonly DrawnRow[] | undefined;
  /** [CMD-32] Present while the Trash is open: its selected row. */
  readonly trash: { readonly selected: string | null } | undefined;
  /**
   * [UI-85] R-290: the selection bar's act. The first command on this target that changes data ends the selection mode,
   * in its job: the act itself, or the pick of the picker or the answer to the question it opened, which keep this
   * target (ADR 055); cancelling them changes nothing, so the mode and its selection stay.
   */
  readonly endsMode?: true;
}

/** The live state a target is copied from. */
export interface LiveSelection {
  /** What is shown (`shownScreen`): the list's selection is a target only while the list is. */
  readonly screen: Shown;
  readonly selection: readonly string[];
  readonly activeId: string | null;
  readonly trash: { readonly selected: string | null };
}

/**
 * A copy of what a command would act on now: later changes to the live state don't reach it. While a
 * screen replaces the list (the Trash, Help, Settings, the view editor) or the phone's views screen is over it,
 * the list's selection is hidden, so nothing is selected ([CMD-32], [CMD-51], [UI-83]).
 */
export function pinTarget(live: LiveSelection, view: View | undefined, drawn: readonly DrawnRow[]): Target {
  const inTrash = live.screen === 'trash';
  return {
    selection: live.screen === 'list' ? [...live.selection] : [],
    drawn: live.screen === 'list' ? drawn : undefined,
    active: live.activeId,
    view,
    group: undefined, // the open view's own
    arranging: 'sidebar', // [CMD-62] the palette's: the sidebar's neighbours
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

/** The target of a view's own action (pin, reset, delete): that view, and no tasks, arranged in the sidebar or Settings ([CMD-62]). */
export function onView(view: View, arranging: Target['arranging']): Target {
  return { selection: [], active: null, view, group: undefined, drawn: undefined, trash: undefined, arranging };
}

/** [CMD-62] A sidebar group as a command's target (its heading's menu, Settings → Views' selection); none once it is gone. */
export function onGroup(
  groups: readonly { id: string }[],
  id: string,
  arranging: Target['arranging'],
): Target | undefined {
  if (!groups.some((g) => g.id === id)) return undefined;
  return { selection: [], active: null, view: undefined, group: id, drawn: undefined, trash: undefined, arranging };
}

/** [UI-57] [UI-58] ADR 104: a view in the sidebar's menu or Settings as a command's target, as if it were open; none once it is gone. */
export function viewTarget(views: readonly View[], viewId: string, arranging: Target['arranging']): Target | undefined {
  const v = views.find((x) => x.id === viewId);
  return v && onView(v, arranging);
}
