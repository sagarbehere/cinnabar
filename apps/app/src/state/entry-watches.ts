// The entry row's watches: the task the phone's sheet made, shown once it closes, and the row kept in step with the list.
import { MADE_MARK_MS, inGroupOf, taskShown } from '@cinnabar/ui/logic';
import { watch } from 'vue';
import type { EntryDeps, entryPlace } from './entry-place';

/** [UI-25] ADR 187 point 4: what the phone's sheet made, selected and ringed once it closes. */
export function showMade(d: EntryDeps) {
  const { state } = d;
  /** [UI-25] ADR 187 point 4: the last task this entry made, and the view it was opened in. */
  let made: string | null = null;
  let openedIn: string | null = null;

  /**
   * [UI-25] ADR 187 point 4: as the phone's sheet closes, however it closes, the last task made in it is selected (the
   * list scrolls to the selected row) and ringed for a moment, so a task placed thousands of rows down is seen once
   * made. Not when the view was left (a switch closes the entry too); the task may have gone meanwhile (undone).
   */
  watch(
    () => state.entry === null,
    (closed) => {
      const id = made;
      made = null;
      if (!closed || !id || !state.phone || state.viewId !== openedIn) return;
      d.post(() => {
        if (!taskShown(d.listRows.value, id)) return;
        d.selectNow(id, 'replace');
        state.made = id;
        d.timers.set(() => {
          if (state.made === id) state.made = null;
        }, MADE_MARK_MS);
      }, 'Show the new task');
    },
    { flush: 'sync' },
  );

  return {
    /** The entry row opens: nothing made in it yet, in the open view. */
    opening() {
      made = null;
      openedIn = state.viewId;
    },
    /** The last task this entry made. */
    made(id: string) {
      made = id;
    },
  };
}

/** [CMD-29] Whether a task is drawn dimmed with nothing drawn below it: there only as the entry row's parent. */
function onlyContext(outline: readonly { id: string; depth: number; dimmed: boolean }[], id: string): boolean {
  const i = outline.findIndex((item) => item.id === id);
  const item = outline[i];
  return item !== undefined && item.dimmed && (outline[i + 1]?.depth ?? -1) <= item.depth;
}

/** [CMD-29] The entry row kept in step with the list while it is open. */
export function followList(d: EntryDeps, place: ReturnType<typeof entryPlace>) {
  const { state } = d;
  const { placeFor, parentOf } = place;
  /**
   * [CMD-29] The view's parent drawn only for the row (an empty pinned view) goes once the row leaves it, however it ends
   * (Enter, Esc, Back, a screen opening; review F2 of 3ca6efd): the outline read again in a job.
   */
  watch(
    () => state.entry?.parent ?? null,
    (now, was) => {
      if (was !== null && now !== was && onlyContext(state.outline, was)) d.post(d.loadOutline, 'Read the list');
    },
    { flush: 'sync' },
  );

  /**
   * [CMD-29] A task the row refers to left the list while it is open (its creation undone, from the toast, or a sync
   * deleting it): the row goes where a new task on its level goes, its level the nearest of its parents still in the
   * list, so where it is drawn and where its task goes stay one (review F1 of bc3b71d). Left: in the list before and not
   * now; a task just created isn't drawn yet, and isn't gone. In step with the list, before a queued key reads the row.
   */
  watch(
    () => (state.entry ? d.listRows.value : null),
    (now, was) => {
      // only while the row is open (review F5 of a40da5d)
      const e = state.entry;
      if (!e || !now || !was) return;
      const left = (id: string | null | undefined) => !!id && taskShown(was, id) && !taskShown(now, id);
      let parent = e.parent;
      while (parent !== null && left(parent)) parent = parentOf(parent);
      if (parent !== e.parent || (typeof e.place === 'object' && left(e.place.after)))
        state.entry = { parent, place: placeFor(parent, 'last'), fallback: null, ...inGroupOf(e) };
      else if (left(e.previous))
        state.entry = { parent: e.parent, place: e.place, fallback: e.fallback, ...inGroupOf(e) }; // Tab's: the task above it then
    },
    { flush: 'sync' },
  );
}
