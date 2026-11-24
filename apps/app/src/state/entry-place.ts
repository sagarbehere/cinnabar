// Where the entry row is drawn, and where Enter makes its task ([CMD-29]).
import {
  entryPlacement,
  groupOrderOf,
  listGroupingOf,
  type CoreContext,
  type EntryPlace,
  type NewTaskAt,
  type Schema,
  type View,
} from '@cinnabar/core';
import { entryAnchorIn, isTimed, rowKey, type ListRow, type Timers } from '@cinnabar/ui/logic';
import { computed, type ComputedRef, type ShallowRef } from 'vue';
import type { JobRun, Runner } from '../runner';
import type { Target } from '../target';
import type { AppState } from './app-state';

/** The entry row as state holds it. */
export type EntryRow = NonNullable<AppState['entry']>;

export interface EntryDeps {
  state: AppState;
  /** [CMD-60] What a typed repeat will do is asked of core. */
  core: CoreContext;
  listRows: ComputedRef<ListRow[]>;
  view: ComputedRef<View | undefined>;
  schema: ShallowRef<Schema | null>;
  /** The tag list's names ([CMD-43]). */
  tagNames: ComputedRef<string[]>;
  weekStart: ComputedRef<Schema['compile']['weekStart']>;
  workdays: ComputedRef<Schema['workdays']>;
  /** [UI-98] */
  timeFormat: ComputedRef<Schema['timeFormat']>;
  keyFor: (idOrKey: string) => string;
  /**
   * [CMD-19] Opens a collapsed parent at once, its copy in the entry's group (all a view without group headings has: ADR
   * 212's amendment of 2026-11-23); the promise is its write on this device.
   */
  openParentIn: (id: string, group: string | undefined) => Promise<void>;
  /** [CMD-55] ADR 212's amendment (b): the entry row opened in a folded group opens it (`folding.ts`). */
  unfoldGroup: (group: string) => Promise<void>;
  enqueue: Runner['enqueue'];
  /** Runs a command inside a job, with the entry row as it was when the title was submitted. */
  runNow: JobRun;
  on: (ids: string[]) => Target;
  /** [CMD-43] The existing tags, for completing `#`. */
  loadTags: () => Promise<void>;
  /** [UI-25] ADR 187 point 4: what shows the task the phone's sheet made, once it closes. */
  post: Runner['post'];
  selectNow: (idOrKey: string, mode: 'replace') => void;
  timers: Timers;
  /** Reads the open view's outline again: the entry row's parent then drawn, as context if need be (`loading.ts`). */
  loadOutline: () => Promise<void>;
}

/** A place the entry row is drawn: after which row, and at what indent. */
const at = (anchorKey: string | null, depth: number) => ({
  anchorKey,
  depth,
  placeholder: depth > 0 ? 'New subtask' : 'New task',
});

/** The index of the last row in a row's subtree. */
function subtreeEnd(rows: readonly ListRow[], i: number): number {
  const row = rows[i];
  if (!row || row.kind !== 'task') return i;
  let end = i;
  while (true) {
    const next = rows[end + 1];
    if (!next || next.kind !== 'task' || next.depth <= row.depth) return end;
    end++;
  }
}

/** Until the row it follows is in the list: where it was drawn, else the list's end. */
function fallback(e: EntryRow, rows: readonly ListRow[]) {
  const f = e.fallback;
  if (f && (f.key === null || rows.some((r) => r.key === f.key))) return at(f.key, f.depth);
  const lastKey = rows.at(-1)?.key ?? null;
  return at(lastKey, (rows.find((r) => r.key === lastKey) as { depth?: number } | undefined)?.depth ?? 0);
}

/** [CMD-29] Where the entry row goes on a level and where it is drawn. */
export function entryPlace(d: EntryDeps, group: () => string | undefined) {
  const { state, listRows } = d;
  /** P1 of the iPhone check: the row's key is found once, never inside the scan (which made every list change 10,000 × 10,000). */
  const rowOf = (id: string | null, group?: string) => {
    if (!id) return -1;
    const own =
      group === undefined ? -1 : listRows.value.findIndex((r) => r.kind === 'task' && r.key === rowKey(id, group)); // [VIEW-18] ADR 212: its copy in the entry's group
    if (own !== -1) return own;
    const key = d.keyFor(id);
    return listRows.value.findIndex((r) => r.kind === 'task' && r.key === key);
  };

  const listGrouping = () =>
    d.view.value && d.schema.value ? listGroupingOf(d.view.value, d.schema.value.filter) : undefined;
  /** [CMD-29] Where the entry row goes on a level, as the open view sorts it. */
  const placeFor = (parent: string | null, manual: EntryPlace): EntryPlace =>
    d.view.value ? entryPlacement(d.view.value, parent, manual) : manual;
  const parentOf = (id: string) => state.rows.get(id)?.parent_id ?? null;

  /**
   * [CMD-22] Right after a task: at the end of its subtree, at its depth. [VIEW-20] After a task of the "At a set time" section, drawn by
   * its time: after its own row in the tree when that is drawn, where the new task goes; else right below its section row, which
   * draws no subtree (review D3 of a5218e7).
   */
  function afterTask(e: EntryRow, rows: readonly ListRow[], after: string) {
    const drawnAt = rowOf(after, e.group);
    const drawn = rows[drawnAt];
    const own = isTimed(drawn) ? rows.findIndex((r) => r.kind === 'task' && r.id === after && !r.timed) : -1;
    const i = own === -1 ? drawnAt : own;
    const row = rows[i];
    return row?.kind === 'task' ? at(rows[subtreeEnd(rows, i)]?.key ?? null, row.depth) : fallback(e, rows);
  }
  /** [CMD-19] Under a parent: right below it (`first`), or at the end of its subtree. */
  function underParent(e: EntryRow, rows: readonly ListRow[], parent: string) {
    const i = rowOf(parent, e.group);
    const row = rows[i];
    if (row?.kind !== 'task') return fallback(e, rows);
    return at(e.place === 'first' ? row.key : (rows[subtreeEnd(rows, i)]?.key ?? null), row.depth + 1);
  }

  /** Where the entry row is drawn: after which row, and at what indent. */
  const entryRow = computed(() => {
    const e = state.entry;
    if (!e) return null;
    const row = placedRow(e, listRows.value);
    return e.text ? { ...row, text: e.text } : row; // [UI-90] the text kept while the app was hidden, which it opens with
  });
  function placedRow(e: EntryRow, rows: readonly ListRow[]) {
    if (typeof e.place === 'object') return afterTask(e, rows, e.place.after);
    if (e.parent !== null) return underParent(e, rows, e.parent);
    const landing = e.group ?? group(); // review F1 of cdae5a0: the row's own group, kept when the task it followed or its parent left
    if (landing !== undefined) return at(entryAnchorIn(rows, landing, e.place, groupOrderOf(listGrouping())), 0); // [VIEW-18] Upcoming's tomorrow, say; ADR 212 a priority's
    return e.place === 'first' ? at(null, 0) : at(rows.at(-1)?.key ?? null, 0);
  }

  return { placeFor, parentOf, entryRow };
}

/** [CMD-27] [CMD-29] Where the entry row makes its task (core's `NewTaskAt`), first or last among its siblings where not below a task. */
type EntryAt =
  Extract<NewTaskAt, { kind: 'below' }> | (Exclude<NewTaskAt, { kind: 'below' }> & { position: 'first' | 'last' });

/** [CMD-27] B-138: where Enter in the entry row makes its task, which `submit` runs and the summary line plans for: below a task, as a subtask, or at the top level. */
export function entryAt(e: { parent: string | null; place: EntryPlace }): EntryAt {
  if (typeof e.place === 'object') return { kind: 'below', after: e.place.after };
  return e.parent !== null
    ? { kind: 'subtask', parent: e.parent, position: e.place }
    : { kind: 'top', position: e.place };
}
