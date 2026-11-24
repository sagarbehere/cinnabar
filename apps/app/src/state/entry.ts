// The entry row (ADR 112): where it opens and reopens, and what follows its task's creation. Where it is drawn is
// `entry-place.ts`, its keys `entry-keys.ts`.
import { newTaskPlace, type EntryPlace } from '@cinnabar/core';
import { entryGroupAt, inGroupOf, reopenedGroup, taskGroupIn, taskShown } from '@cinnabar/ui/logic';
import { entryKeys } from './entry-keys';
import { entryPlace, type EntryDeps, type EntryRow } from './entry-place';
import { quickEntryOf } from './entry-quick';
import { followList, showMade } from './entry-watches';
import type { KeptEntry } from './typing';

/** [CMD-55] ADR 212's amendment (b): the entry row's group unfolded, if it has one: the promise of that change kept on this device. */
const unfoldedFor = (d: Pick<EntryDeps, 'unfoldGroup'>, e: { group?: string } | null) =>
  e?.group === undefined ? undefined : d.unfoldGroup(e.group);

/** [CMD-29] The entry row's parent drawn, as context if nothing below it matches (an empty pinned view; review F1 of 182e34d). */
async function drawParent(d: Pick<EntryDeps, 'state' | 'listRows' | 'loadOutline'>) {
  const parent = d.state.entry?.parent ?? null;
  if (parent !== null && !taskShown(d.listRows.value, parent)) await d.loadOutline();
}

/** Whether `id` is the view's level's parent (`top`) or one of its ancestors: a task the view draws only as context. */
function aboveTheLevel(id: string, top: string | null, parentOf: (id: string) => string | null): boolean {
  for (let at = top; at !== null; at = parentOf(at)) if (at === id) return true;
  return false;
}

/**
 * [CMD-22] [CMD-19] [CMD-29] Where the entry row opens: as the first subtask of the one task selected (⇧N), below it (N),
 * or where a new top-level task goes in the view (⌘N: `top`, the parent its rules give); `open`, the parent to expand.
 * N on the view's parent, or a task above it, drawn as context, opens as ⌘N: below it is outside the view (review F2 of 182e34d).
 */
function whereEntryOpens(
  kind: 'task' | 'below' | 'subtask',
  one: string | null,
  top: string | null,
  parentOf: (id: string) => string | null,
) {
  if (kind === 'subtask' && one) return { parent: one, place: 'first' as EntryPlace, open: one, tab: {} }; // [CMD-19] directly below the parent
  if (kind === 'below' && one && !aboveTheLevel(one, top, parentOf))
    return { parent: parentOf(one), place: { after: one } as EntryPlace, open: null, tab: tabUnder(one) };
  return { parent: top, place: 'last' as EntryPlace, open: top, tab: {} };
}

/**
 * [UI-90] D85: the parent a kept entry reopens under: the task it was after, if drawn (not just loaded, R-307), under
 * that task's parent as it is now (another device may have moved it), as Enter below a task reads it ([CMD-22]); else
 * where it was kept, or the view's level ([CMD-29]).
 */
function whereEntryReopens(
  place: EntryPlace,
  kept: { parent: string | null; previous?: string },
  view: { top: string | null; drawn: (id: string) => boolean; parentOf: (id: string) => string | null },
) {
  const { top, drawn, parentOf } = view;
  const after = typeof place === 'object' && drawn(place.after) ? place.after : null;
  if (after) return { parent: parentOf(after), tab: tabUnder(after) };
  const parent = kept.parent ?? top;
  // B-170 review F1 of 107dcf7: a sorted level keeps no `after`; the task Tab nested under, if still drawn on this level
  const previous =
    kept.previous !== undefined && drawn(kept.previous) && parentOf(kept.previous) === parent ? kept.previous : null;
  return { parent, tab: previous ? tabUnder(previous) : {} };
}

/** [CMD-27] B-170: the task the row was opened below is what Tab nests it under, wherever the view's sort draws the row. */
const tabUnder = (after: string): { previous?: string } => ({ previous: after });

/**
 * [CMD-29] [INV-11] Where a new top-level task goes in the open view: the parent its rules give it (a task's pinned view:
 * that task; null: the top level), read as the row opens, so the row opens where Enter puts its task and ⇧Tab goes no
 * further out.
 */
function newTaskLevel(d: Pick<EntryDeps, 'core' | 'schema' | 'view' | 'state'>) {
  const { state } = d;
  return {
    async read() {
      const s = d.schema.value;
      const v = d.view.value;
      state.landing = s && v ? await newTaskPlace(d.core, s, v) : { parent: null }; // state: where the row is drawn, and the outline's context, follow it
      return state.landing.parent;
    },
    top: () => state.landing.parent,
    /** [VIEW-18] The group a new top-level task lands in: a date's day, or a choice property's option (ADR 212); absent in a view grouped by neither. */
    group: () => state.landing.group,
  };
}

export function createEntry(d: EntryDeps) {
  const { state } = d;
  const level = newTaskLevel(d);
  const place = entryPlace(d, level.group);
  const { placeFor, parentOf, entryRow } = place;
  const shown = showMade(d);
  followList(d, place);

  /** [CMD-22] [CMD-19] Opens the entry row: a new top-level task, one below the task, or its first subtask. */
  async function startEntry(kind: 'task' | 'below' | 'subtask', selection: readonly string[]) {
    shown.opening();
    const one = selection.length === 1 ? (selection[0] as string) : null;
    const at = whereEntryOpens(kind, one, await level.read(), parentOf);
    state.entry = {
      parent: at.parent,
      place: placeFor(at.parent, at.place),
      fallback: null,
      ...at.tab,
      ...entryGroupAt(kind, one, state.landing.group, (id) => taskGroupIn(d.listRows.value, d.keyFor, id)),
    }; // [VIEW-18] ADR 212
    const opened = at.open === null ? undefined : d.openParentIn(at.open, state.entry.group); // its copy in the entry's group
    await Promise.all([opened, unfoldedFor(d, state.entry), d.loadTags()]); // [CMD-43] the existing tags, for completing `#`
    await drawParent(d);
  }

  /**
   * [UI-90] D85: reopens the entry where it was kept (`whereEntryReopens`), at `place` as the view places it, with the
   * title typed (`text`), its parent open.
   */
  async function reopenEntry(keptParent: string | null, place: EntryPlace, { text, previous, group }: KeptEntry) {
    shown.opening();
    const top = await level.read();
    const { parent, tab } = whereEntryReopens(
      place,
      { parent: keptParent, ...(previous ? { previous } : {}) },
      { top, drawn: (id) => taskShown(d.listRows.value, id), parentOf },
    );
    state.entry = {
      parent,
      place: placeFor(parent, place),
      fallback: null,
      text,
      ...tab,
      ...(group !== undefined
        ? { group }
        : reopenedGroup(place, parent, state.landing.group, (id) => taskGroupIn(d.listRows.value, d.keyFor, id))),
    }; // kept, else worked out (text kept by an older version)
    const opened = parent ? d.openParentIn(parent, state.entry.group) : undefined; // its copy in the entry's group
    await Promise.all([opened, unfoldedFor(d, state.entry), d.loadTags()]);
    await drawParent(d);
  }

  /**
   * [CMD-29] After the entry row's task was created: the row moves below it now, so the refresh draws
   * both at once; until the new row is in the list the entry row keeps exactly its old spot.
   */
  function followCreated(created: string, submitted: EntryRow) {
    shown.made(created);
    if (state.entry !== submitted) return;
    const p = state.entry.parent;
    const was = entryRow.value;
    state.entry = {
      parent: p,
      place: placeFor(p, { after: created }),
      fallback: was ? { key: was.anchorKey, depth: was.depth } : null,
      previous: created,
      ...inGroupOf(state.entry),
    }; // B-166: its group, not the heading above it until the task is drawn
  }

  const quickEntry = quickEntryOf(d, entryRow);
  return { entryRow, quickEntry, entry: entryKeys(d, place, level.top), startEntry, reopenEntry, followCreated };
}
