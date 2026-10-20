// The entry row (ADR 112): where it is drawn, where its task will go ([CMD-29]), and its keys:
// Enter, Tab, ⇧Tab and ending it ([CMD-27], [UI-52]).
import { entryPlacement, type EntryPlace, type QuickValues, type Schema, type View } from '@cinnabar/core';
import type { ListRow } from '@cinnabar/ui/logic';
import { computed, type ComputedRef, type ShallowRef } from 'vue';
import type { JobRun, Runner } from '../runner';
import type { Target } from '../target';
import type { AppState } from './app-state';

/** The entry row as state holds it. */
export type EntryRow = NonNullable<AppState['entry']>;

export interface EntryDeps {
  state: AppState;
  listRows: ComputedRef<ListRow[]>;
  view: ComputedRef<View | undefined>;
  schema: ShallowRef<Schema | null>;
  /** The tag list's names ([CMD-43]). */
  tagNames: ComputedRef<string[]>;
  weekStart: ComputedRef<Schema['compile']['weekStart']>;
  keyFor: (idOrKey: string) => string;
  /** [CMD-19] Opens a collapsed parent at once; the promise is its write on this device. */
  setExpanded: (id: string, expanded: boolean) => Promise<void>;
  enqueue: Runner['enqueue'];
  post: Runner['post'];
  /** Runs a command inside a job, with the entry row as it was when the title was submitted. */
  runNow: JobRun;
  on: (ids: string[]) => Target;
  /** [CMD-43] The existing tags, for completing `#`. */
  loadTags: () => Promise<void>;
}

/** [CMD-29] Where the entry row goes on a level and where it is drawn. */
function entryPlace(d: EntryDeps) {
  const { state, listRows } = d;
  const rowOf = (id: string | null) => (id ? listRows.value.findIndex((r) => r.kind === 'task' && r.key === d.keyFor(id)) : -1);
  /** The index of the last row in a row's subtree. */
  function subtreeEnd(i: number): number {
    const row = listRows.value[i];
    if (!row || row.kind !== 'task') return i;
    let end = i;
    while (true) {
      const next = listRows.value[end + 1];
      if (!next || next.kind !== 'task' || next.depth <= row.depth) return end;
      end++;
    }
  }

  /** [CMD-29] Where the entry row goes on a level, as the open view sorts it. */
  const placeFor = (parent: string | null, manual: EntryPlace): EntryPlace => (d.view.value ? entryPlacement(d.view.value, parent, manual) : manual);
  const parentOf = (id: string) => (state.rows.get(id)?.parent_id as string | null | undefined) ?? null;

  const at = (anchorKey: string | null, depth: number) => ({ anchorKey, depth, placeholder: depth > 0 ? 'New subtask' : 'New task' });
  /** Until the row it follows is in the list (or if it left): where it was drawn, else the list's end. */
  function fallback(e: EntryRow, rows: readonly ListRow[]) {
    const f = e.fallback;
    if (f && (f.key === null || rows.some((r) => r.key === f.key))) return at(f.key, f.depth);
    const lastKey = rows.at(-1)?.key ?? null;
    return at(lastKey, (rows.find((r) => r.key === lastKey) as { depth?: number } | undefined)?.depth ?? 0);
  }

  /** [CMD-22] Right after a task: at the end of its subtree, at its depth. */
  function afterTask(e: EntryRow, rows: readonly ListRow[], after: string) {
    const i = rowOf(after);
    const row = rows[i];
    return row?.kind === 'task' ? at(rows[subtreeEnd(i)]?.key ?? null, row.depth) : fallback(e, rows);
  }
  /** [CMD-19] Under a parent: right below it (`first`), or at the end of its subtree. */
  function underParent(e: EntryRow, rows: readonly ListRow[], parent: string) {
    const i = rowOf(parent);
    const row = rows[i];
    if (row?.kind !== 'task') return fallback(e, rows);
    return at(e.place === 'first' ? row.key : rows[subtreeEnd(i)]?.key ?? null, row.depth + 1);
  }

  /** Where the entry row is drawn: after which row, and at what indent. */
  const entryRow = computed(() => {
    const e = state.entry;
    if (!e) return null;
    const rows = listRows.value;
    if (typeof e.place === 'object') return afterTask(e, rows, e.place.after);
    if (e.parent === null) return e.place === 'first' ? at(null, 0) : at(rows.at(-1)?.key ?? null, 0);
    return underParent(e, rows, e.parent);
  });

  return { placeFor, parentOf, entryRow };
}

/** The entry row's keys, each queued so it acts where the keys before it left the row (ADR 053, ADR 055). */
function entryKeys(d: EntryDeps, place: ReturnType<typeof entryPlace>) {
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
        if (typeof e.place === 'object') return d.runNow('task.newBelow', pin([e.place.after], { title: t, ...typed }));
        if (e.parent !== null) return d.runNow('task.newSubtask', pin([e.parent], { title: t, position: e.place, ...typed }));
        return d.runNow('task.new', pin([], { title: t, position: e.place, ...typed }));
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
        const rows = listRows.value;
        // The task just entered on this level (below the row in a newest-first level), else the one above.
        let above: string | null = state.entry.previous ?? null;
        for (let j = above ? -1 : rows.findIndex((r) => r.key === at.anchorKey); j >= 0; j--) {
          const r = rows[j];
          if (r?.kind !== 'task') break; // a date heading: nothing above in this group
          if (r.depth < at.depth) break;
          if (r.depth === at.depth) {
            above = r.id;
            break;
          }
        }
        if (!above) return;
        const opened = d.setExpanded(above, true);
        state.entry = { parent: above, place: placeFor(above, 'last'), fallback: null };
        return opened;
      }, 'Indent the new task');
    },
    /** ⇧Tab: move out one level, below the current parent. */
    outdent() {
      return d.enqueue(() => {
        const e = state.entry;
        const parent = e ? (typeof e.place === 'object' ? parentOf(e.place.after) : e.parent) : null;
        if (!e || parent === null) return;
        const grand = parentOf(parent);
        state.entry = { parent: grand, place: placeFor(grand, { after: parent }), fallback: null, previous: parent };
      }, 'Outdent the new task');
    },
    /**
     * Enter (ADR 026), Esc, Enter on an empty row, or a click elsewhere (keeping a typed title).
     * Queued, so keys pressed right after apply once the entry is over; a typed title is submitted first.
     */
    async end(title = '', values?: QuickValues) {
      await Promise.all([entry.submit(title, values), d.enqueue(endNow, 'End the new task')]);
    },
    /** [CMD-27] A drag ends the entry: queued, so a submit pressed before it still finds the row and keeps its title (R-153). */
    endLater: () => d.post(endNow, 'End the new task'),
  };
  return entry;
}

export function createEntry(d: EntryDeps) {
  const { state } = d;
  const place = entryPlace(d);
  const { placeFor, parentOf, entryRow } = place;

  /** [CMD-22] [CMD-19] Opens the entry row: a new top-level task, one below the task, or its first subtask. */
  async function startEntry(kind: 'task' | 'below' | 'subtask', selection: readonly string[]) {
    const one = selection.length === 1 ? (selection[0] as string) : null;
    let opened: Promise<void> | undefined;
    if (kind === 'subtask' && one) {
      opened = d.setExpanded(one, true);
      state.entry = { parent: one, place: placeFor(one, 'first'), fallback: null }; // [CMD-19] directly below the parent
    } else if (kind === 'below' && one) {
      const parent = parentOf(one);
      state.entry = { parent, place: placeFor(parent, { after: one }), fallback: null };
    } else state.entry = { parent: null, place: placeFor(null, 'last'), fallback: null };
    await Promise.all([opened, d.loadTags()]); // [CMD-43] the existing tags, for completing `#`
  }

  /**
   * [CMD-29] After the entry row's task was created: the row moves below it now, so the refresh draws
   * both at once; until the new row is in the list the entry row keeps exactly its old spot.
   */
  function followCreated(created: string, submitted: EntryRow) {
    if (state.entry !== submitted) return;
    const p = state.entry.parent;
    const was = entryRow.value;
    state.entry = { parent: p, place: placeFor(p, { after: created }), fallback: was ? { key: was.anchorKey, depth: was.depth } : null, previous: created };
  }

  /** [CMD-36] What the entry row's quick entry needs. */
  const quickEntry = computed(() => ({ properties: d.schema.value?.properties ?? [], tags: d.tagNames.value, today: state.today, weekStart: d.weekStart.value }));

  return { entryRow, quickEntry, entry: entryKeys(d, place), startEntry, followCreated };
}
