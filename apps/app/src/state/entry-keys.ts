// The entry row's keys: Enter, Tab, ⇧Tab and ending it ([CMD-27], [UI-52]).
import type { QuickValues } from '@cinnabar/core';
import { entryGroupOf, inGroupOf, type ListRow } from '@cinnabar/ui/logic';
import { entryAt, type EntryDeps, type entryPlace, type EntryRow } from './entry-place';

/** Tab's task to nest under: the task just entered on this level (below the row in a newest-first level), else the one above. */
function taskAbove(
  entry: EntryRow,
  at: { anchorKey: string | null; depth: number },
  rows: readonly ListRow[],
): string | null {
  const above = entry.previous ?? null;
  for (let j = above ? -1 : rows.findIndex((r) => r.key === at.anchorKey); j >= 0; j--) {
    const r = rows[j];
    if (r?.kind !== 'task') break; // a date heading: nothing above in this group
    // [VIEW-20] a row of the "At a set time" section is drawn by its time: only the task the new one follows takes it (its next sibling)
    if (r.timed && !(typeof entry.place === 'object' && entry.place.after === r.id)) break;
    if (r.depth < at.depth) break;
    if (r.depth === at.depth) return r.id;
  }
  return above;
}

/** The entry row's keys, each queued so it acts where the keys before it left the row (ADR 053, ADR 055). */
export function entryKeys(d: EntryDeps, place: ReturnType<typeof entryPlace>, top: () => string | null) {
  const { state, listRows } = d;
  const { placeFor, parentOf, entryRow } = place;
  /** Inside a job: the entry row is over. */
  const endNow = () => void (state.entry = null);
  const entry = {
    /**
     * Enter with a title: create it where the row is; the next row opens where the next one will go.
     * Queued like Tab, so the row's place is read after the keys before it (Enter, Tab, Enter typed
     * fast makes a subtask).
     */
    submit(title: string, values?: QuickValues) {
      const t = title.trim();
      if (!t) return Promise.resolve();
      const typed = values ? { values } : {}; // [CMD-36] fields typed with the title
      return d.enqueue(() => {
        const e = state.entry;
        if (!e) return;
        // ADR 055: like a key, the entry row acts on where the keys before it left the row
        const pin = <A>(ids: string[], args: A) => ({ args, target: d.on(ids), entry: e });
        const at = entryAt(e); // B-138: the place the preview plans for
        const group = entryGroupOf(e, entryRow.value, listRows.value);
        const extra = { ...typed, ...(group === undefined ? {} : { group }) };
        if (at.kind === 'below') return d.runNow('task.newBelow', pin([at.after], { title: t, ...extra }));
        if (at.kind === 'subtask')
          return d.runNow('task.newSubtask', pin([at.parent], { title: t, position: at.position, ...extra }));
        return d.runNow('task.new', pin([], { title: t, position: at.position, ...extra }));
      }, 'task.new');
    },
    /**
     * Tab: become a subtask of the task just above the entry row at the same level. Queued behind
     * any task still being created, so a fast Tab applies to the row's new place.
     */
    indent() {
      return d.enqueue(() => {
        const at = entryRow.value;
        if (!state.entry || !at) return;
        const above = taskAbove(state.entry, at, listRows.value);
        if (!above) return;
        const opened = d.openParentIn(above, state.entry.group);
        state.entry = { parent: above, place: placeFor(above, 'last'), fallback: null, ...inGroupOf(state.entry) };
        return opened;
      }, 'Indent the new task');
    },
    /** ⇧Tab: move out one level, below the current parent. */
    outdent() {
      return d.enqueue(() => {
        const e = state.entry;
        const parent = e?.parent ?? null; // the row's level, also when the task it follows has gone
        if (!e || parent === null || parent === top()) return; // [CMD-29] no further out than the view's new tasks go
        const grand = parentOf(parent);
        state.entry = {
          parent: grand,
          place: placeFor(grand, { after: parent }),
          fallback: null,
          previous: parent,
          ...inGroupOf(e),
        };
      }, 'Outdent the new task');
    },
    /**
     * Enter (ADR 026), Esc, Enter on an empty row, or a click elsewhere (keeping a typed title).
     * Queued, so keys pressed right after apply once the entry is over; a typed title is submitted first.
     */
    async end(title = '', values?: QuickValues) {
      await Promise.all([entry.submit(title, values), d.enqueue(endNow, 'End the new task')]);
    },
  };
  return entry;
}
