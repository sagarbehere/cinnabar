// The entry row (ADR 112): where it is drawn, where its task will go ([CMD-29]), and its keys:
// Enter, Tab, ⇧Tab and ending it ([CMD-27], [UI-52]).
import { entryPlacement, groupOrderOf, listGroupingOf, newTaskInputAt, newTaskPlace, previewNewTaskGroup, previewNewTaskRepeat, previewRowEditRepeat, type CoreContext, type EntryPlace, type NewTaskAt, type QuickValues, type Schema, type View } from '@cinnabar/core';
import { groupAbove, groupOfKey, MADE_MARK_MS, rowKey, taskShown, type GroupValuer, type ListRow, type RepeatPreviewer, type Timers } from '@cinnabar/ui/logic';
import { computed, watch, type ComputedRef, type ShallowRef } from 'vue';
import type { JobRun, Runner } from '../runner';
import type { Target } from '../target';
import type { KeptEntry } from './typing';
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
  /** [CMD-19] Opens a collapsed parent at once; the promise is its write on this device. */
  setExpanded: (id: string, expanded: boolean) => Promise<void>;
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

/**
 * [CMD-29] [VIEW-18] The row a new top-level task's entry row follows in a grouped view, the task landing in `group`
 * (a date's day, or a choice property's option, ADR 212): the group's heading (`first`) or its last row; a group not
 * drawn yet, where it will be drawn (after the groups before it in core's `groupOrderOf`), its heading coming with the task.
 */
function inGroup(rows: readonly ListRow[], group: string, place: EntryPlace, groupOrder: (a: string, b: string) => number): string | null {
  let before: string | null = null; // the last row of the groups that come before it
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as ListRow;
    if (row.kind === 'heading' && row.group !== undefined) {
      const order = groupOrder(row.group, group);
      if (order > 0) return before;
      if (order === 0 && place === 'first') return row.key;
    }
    before = row.key;
  }
  return before;
}

/** [VIEW-18] ADR 212: the group an entry row opens in: a new top-level task's landing group; one below or under the selected task, that row's. */
function entryGroupAt(kind: 'task' | 'below' | 'subtask', one: string | null, landing: string | undefined, groupOf: (id: string) => string | undefined): { group?: string } {
  const group = one === null || kind === 'task' ? landing : groupOf(one);
  return group === undefined ? {} : { group };
}

/** [VIEW-18] ADR 212 (review F2 of fe2f84b): a reopened entry row's group: the task it follows', else its parent's, else the landing group. */
function reopenedGroup(place: EntryPlace, parent: string | null, landing: string | undefined, groupOf: (id: string) => string | undefined): { group?: string } {
  const near = typeof place === 'object' ? place.after : parent;
  return entryGroupAt(near === null ? 'task' : 'below', near, landing, groupOf);
}

/**
 * [VIEW-18] ADR 212: the group task `id` is drawn in: its selected copy's (`keyFor`), or, drawn in the "At a time" section
 * (no group, review F1 of fe2f84b), its copy in the tree's; with none drawn there (D117), the group its value puts it in
 * (core's `taskGroup`, B-168; '' for none, as a key's).
 */
function taskGroupIn(rows: readonly ListRow[], keyFor: (id: string) => string, id: string): string | undefined {
  const drawn = groupOfKey(keyFor(id)) ?? groupOfKey(rows.find((r) => r.kind === 'task' && r.id === id && !r.timed)?.key ?? id);
  if (drawn !== undefined) return drawn;
  const own = rows.find((r) => r.kind === 'task' && r.id === id && r.timed);
  const value = own?.kind === 'task' ? own.item.taskGroup : undefined;
  return value === undefined ? undefined : value ?? '';
}

/** [VIEW-18] ADR 212: an entry row's group, kept as it moves level (Tab, ⇧Tab). */
const inGroupOf = (e: { group?: string } | null): { group?: string } => (e?.group === undefined ? {} : { group: e.group });

/** [VIEW-18] ADR 212: the group the entry row is drawn in (after the row `anchorKey`), as a drop line reads its own (`groupAbove`). */
function drawnGroup(row: { anchorKey: string | null } | null, rows: readonly ListRow[]): string | undefined {
  if (!row) return undefined;
  return groupAbove(rows, row.anchorKey === null ? 0 : rows.findIndex((r) => r.key === row.anchorKey) + 1);
}

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5: the group whose option the entry row's task takes: the one it was opened in, else the
 * one it is drawn in. Enter's write and the summary line's asker both read it (review F1 of 4db2ef0).
 */
const entryGroupOf = (e: { group?: string } | null, row: { anchorKey: string | null } | null, rows: readonly ListRow[]): string | undefined =>
  e?.group ?? (e ? drawnGroup(row, rows) : undefined);

/** [CMD-55] ADR 212's amendment (b): the entry row's group unfolded, if it has one: the promise of that change kept on this device. */
const unfoldedFor = (d: Pick<EntryDeps, 'unfoldGroup'>, e: { group?: string } | null) => (e?.group === undefined ? undefined : d.unfoldGroup(e.group));

/** [CMD-29] Where the entry row goes on a level and where it is drawn. */
function entryPlace(d: EntryDeps, group: () => string | undefined) {
  const { state, listRows } = d;
  /** P1 of the iPhone check: the row's key is found once, never inside the scan (which made every list change 10,000 × 10,000). */
  const rowOf = (id: string | null, group?: string) => {
    if (!id) return -1;
    const own = group === undefined ? -1 : listRows.value.findIndex((r) => r.kind === 'task' && r.key === rowKey(id, group)); // [VIEW-18] ADR 212: its copy in the entry's group
    if (own !== -1) return own;
    const key = d.keyFor(id);
    return listRows.value.findIndex((r) => r.kind === 'task' && r.key === key);
  };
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

  const listGrouping = () => (d.view.value && d.schema.value ? listGroupingOf(d.view.value, d.schema.value.filter) : undefined);
  /** [CMD-29] Where the entry row goes on a level, as the open view sorts it. */
  const placeFor = (parent: string | null, manual: EntryPlace): EntryPlace => (d.view.value ? entryPlacement(d.view.value, parent, manual) : manual);
  const parentOf = (id: string) => state.rows.get(id)?.parent_id ?? null;

  const at = (anchorKey: string | null, depth: number) => ({ anchorKey, depth, placeholder: depth > 0 ? 'New subtask' : 'New task' });
  /** Until the row it follows is in the list: where it was drawn, else the list's end. */
  function fallback(e: EntryRow, rows: readonly ListRow[]) {
    const f = e.fallback;
    if (f && (f.key === null || rows.some((r) => r.key === f.key))) return at(f.key, f.depth);
    const lastKey = rows.at(-1)?.key ?? null;
    return at(lastKey, (rows.find((r) => r.key === lastKey) as { depth?: number } | undefined)?.depth ?? 0);
  }

  /**
   * [CMD-22] Right after a task: at the end of its subtree, at its depth. [VIEW-20] After a task of the "At a time" section, drawn by
   * its time: after its own row in the tree when that is drawn, where the new task goes; else right below its section row, which
   * draws no subtree (review D3 of a5218e7).
   */
  function afterTask(e: EntryRow, rows: readonly ListRow[], after: string) {
    const drawnAt = rowOf(after, e.group);
    const drawn = rows[drawnAt];
    const own = drawn?.kind === 'task' && drawn.timed ? rows.findIndex((r) => r.kind === 'task' && r.id === after && !r.timed) : -1;
    const i = own === -1 ? drawnAt : own;
    const row = rows[i];
    return row?.kind === 'task' ? at(rows[subtreeEnd(i)]?.key ?? null, row.depth) : fallback(e, rows);
  }
  /** [CMD-19] Under a parent: right below it (`first`), or at the end of its subtree. */
  function underParent(e: EntryRow, rows: readonly ListRow[], parent: string) {
    const i = rowOf(parent, e.group);
    const row = rows[i];
    if (row?.kind !== 'task') return fallback(e, rows);
    return at(e.place === 'first' ? row.key : rows[subtreeEnd(i)]?.key ?? null, row.depth + 1);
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
    if (landing !== undefined) return at(inGroup(rows, landing, e.place, groupOrderOf(listGrouping())), 0); // [VIEW-18] Upcoming's tomorrow, say; ADR 212 a priority's
    return e.place === 'first' ? at(null, 0) : at(rows.at(-1)?.key ?? null, 0);
  }

  return { placeFor, parentOf, entryRow };
}

/** The entry row's keys, each queued so it acts where the keys before it left the row (ADR 053, ADR 055). */
function entryKeys(d: EntryDeps, place: ReturnType<typeof entryPlace>, top: () => string | null) {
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
        if (at.kind === 'subtask') return d.runNow('task.newSubtask', pin([at.parent], { title: t, position: at.position, ...extra }));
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
        const rows = listRows.value;
        // The task just entered on this level (below the row in a newest-first level), else the one above.
        let above: string | null = state.entry.previous ?? null;
        for (let j = above ? -1 : rows.findIndex((r) => r.key === at.anchorKey); j >= 0; j--) {
          const r = rows[j];
          if (r?.kind !== 'task') break; // a date heading: nothing above in this group
          // [VIEW-20] a row of the "At a time" section is drawn by its time: only the task the new one follows takes it (its next sibling)
          if (r.timed && !(typeof state.entry.place === 'object' && state.entry.place.after === r.id)) break;
          if (r.depth < at.depth) break;
          if (r.depth === at.depth) {
            above = r.id;
            break;
          }
        }
        if (!above) return;
        const opened = d.setExpanded(above, true);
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
        state.entry = { parent: grand, place: placeFor(grand, { after: parent }), fallback: null, previous: parent, ...inGroupOf(e) };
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

/** [CMD-27] [CMD-29] Where the entry row makes its task (core's `NewTaskAt`), first or last among its siblings where not below a task. */
type EntryAt = Extract<NewTaskAt, { kind: 'below' }> | (Exclude<NewTaskAt, { kind: 'below' }> & { position: 'first' | 'last' });

/** [CMD-27] B-138: where Enter in the entry row makes its task, which `submit` runs and the summary line plans for: below a task, as a subtask, or at the top level. */
function entryAt(e: { parent: string | null; place: EntryPlace }): EntryAt {
  if (typeof e.place === 'object') return { kind: 'below', after: e.place.after };
  return e.parent !== null ? { kind: 'subtask', parent: e.parent, position: e.place } : { kind: 'top', position: e.place };
}

/**
 * [UI-68] [UI-70] [CMD-60] What a typed repeat will do, as core plans the write: a row edit's (`id`), or the entry row's new
 * task, with the input its command sends where the row is (`newTaskInputAt`, B-138: below a task, its parent as stored now).
 * `_shown`, the list the last refresh drew, isn't read: a new one makes a new previewer, so the line is asked again from what
 * is stored now (another device's move of the task above, its parent's dates edited; review F2 of fb8a2e2).
 */
function entryRepeatPreview(d: EntryDeps, at: NewTaskAt, _shown: unknown): RepeatPreviewer {
  return async ({ title, values, clear, id }) => {
    const schema = d.schema.value;
    if (!schema) return null;
    if (id !== undefined) return previewRowEditRepeat(d.core, schema, { id, edit: { values, clear } });
    const input = await newTaskInputAt(d.core, schema, at, { title, values }); // as its command sends it
    return previewNewTaskRepeat(d.core, schema, { ...input, viewId: d.view.value?.id });
  };
}

/**
 * [CMD-29] ADR 212's amendment, point 7: the option the entry row's group gives its new task, as its command's plan works it
 * out (`previewNewTaskGroup` over the input `newTaskInputAt` makes, R-501), for the summary line. `_shown` isn't read: a refresh makes a new valuer, so it is asked again (a
 * parent's value changed meanwhile), as `entryRepeatPreview`'s.
 */
function entryGroupValuer(d: EntryDeps, at: NewTaskAt, group: string | undefined, _shown: unknown): GroupValuer {
  const ask: GroupValuer['ask'] = async (typed) => {
    const schema = d.schema.value;
    if (!schema) return undefined;
    const input = await newTaskInputAt(d.core, schema, at, { title: '', values: { tags: [], props: typed }, group }); // as its command sends it
    return previewNewTaskGroup(d.core, schema, { ...input, viewId: d.view.value?.id });
  };
  return { place: JSON.stringify([at, group ?? null]), ask };
}

/** [CMD-29] The entry row's parent drawn, as context if nothing below it matches (an empty pinned view; review F1 of 182e34d). */
async function drawParent(d: Pick<EntryDeps, 'state' | 'listRows' | 'loadOutline'>) {
  const parent = d.state.entry?.parent ?? null;
  if (parent !== null && !taskShown(d.listRows.value, parent)) await d.loadOutline();
}

/** [CMD-29] Whether a task is drawn dimmed with nothing drawn below it: there only as the entry row's parent. */
function onlyContext(outline: readonly { id: string; depth: number; dimmed: boolean }[], id: string): boolean {
  const i = outline.findIndex((item) => item.id === id);
  const item = outline[i];
  return item !== undefined && item.dimmed && (outline[i + 1]?.depth ?? -1) <= item.depth;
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
function whereEntryOpens(kind: 'task' | 'below' | 'subtask', one: string | null, top: string | null, parentOf: (id: string) => string | null) {
  if (kind === 'subtask' && one) return { parent: one, place: 'first' as EntryPlace, open: one, tab: {} }; // [CMD-19] directly below the parent
  if (kind === 'below' && one && !aboveTheLevel(one, top, parentOf)) return { parent: parentOf(one), place: { after: one } as EntryPlace, open: null, tab: tabUnder(one) };
  return { parent: top, place: 'last' as EntryPlace, open: top, tab: {} };
}

/**
 * [UI-90] D85: the parent a kept entry reopens under: the task it was after, if drawn (not just loaded, R-307), under
 * that task's parent as it is now (another device may have moved it), as Enter below a task reads it ([CMD-22]); else
 * where it was kept, or the view's level ([CMD-29]).
 */
function whereEntryReopens(place: EntryPlace, kept: { parent: string | null; previous?: string }, view: { top: string | null; drawn: (id: string) => boolean; parentOf: (id: string) => string | null }) {
  const { top, drawn, parentOf } = view;
  const after = typeof place === 'object' && drawn(place.after) ? place.after : null;
  if (after) return { parent: parentOf(after), tab: tabUnder(after) };
  const parent = kept.parent ?? top;
  // B-170 review F1 of 107dcf7: a sorted level keeps no `after`; the task Tab nested under, if still drawn on this level
  const previous = kept.previous !== undefined && drawn(kept.previous) && parentOf(kept.previous) === parent ? kept.previous : null;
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
  /** [UI-25] ADR 187 point 4: the last task this entry made, and the view it was opened in. */
  let made: string | null = null;
  let openedIn: string | null = null;
  const opening = () => { made = null; openedIn = state.viewId; };

  /**
   * [UI-25] ADR 187 point 4: as the phone's sheet closes, however it closes, the last task made in it is selected (the
   * list scrolls to the selected row) and ringed for a moment, so a task placed thousands of rows down is seen once
   * made. Not when the view was left (a switch closes the entry too); the task may have gone meanwhile (undone).
   */
  watch(() => state.entry === null, (closed) => {
    const id = made;
    made = null;
    if (!closed || !id || !state.phone || state.viewId !== openedIn) return;
    d.post(() => {
      if (!taskShown(d.listRows.value, id)) return;
      d.selectNow(id, 'replace');
      state.made = id;
      d.timers.set(() => { if (state.made === id) state.made = null; }, MADE_MARK_MS);
    }, 'Show the new task');
  }, { flush: 'sync' });

  /**
   * [CMD-29] The view's parent drawn only for the row (an empty pinned view) goes once the row leaves it, however it ends
   * (Enter, Esc, Back, a screen opening; review F2 of 3ca6efd): the outline read again in a job.
   */
  watch(() => state.entry?.parent ?? null, (now, was) => {
    if (was !== null && now !== was && onlyContext(state.outline, was)) d.post(d.loadOutline, 'Read the list');
  }, { flush: 'sync' });

  /**
   * [CMD-29] A task the row refers to left the list while it is open (its creation undone, from the toast, or a sync
   * deleting it): the row goes where a new task on its level goes, its level the nearest of its parents still in the
   * list, so where it is drawn and where its task goes stay one (review F1 of bc3b71d). Left: in the list before and not
   * now; a task just created isn't drawn yet, and isn't gone. In step with the list, before a queued key reads the row.
   */
  watch(() => (state.entry ? d.listRows.value : null), (now, was) => { // only while the row is open (review F5 of a40da5d)
    const e = state.entry;
    if (!e || !now || !was) return;
    const left = (id: string | null | undefined) => !!id && taskShown(was, id) && !taskShown(now, id);
    let parent = e.parent;
    while (parent !== null && left(parent)) parent = parentOf(parent);
    if (parent !== e.parent || (typeof e.place === 'object' && left(e.place.after))) state.entry = { parent, place: placeFor(parent, 'last'), fallback: null, ...inGroupOf(e) };
    else if (left(e.previous)) state.entry = { parent: e.parent, place: e.place, fallback: e.fallback, ...inGroupOf(e) }; // Tab's: the task above it then
  }, { flush: 'sync' });

  /** [CMD-22] [CMD-19] Opens the entry row: a new top-level task, one below the task, or its first subtask. */
  async function startEntry(kind: 'task' | 'below' | 'subtask', selection: readonly string[]) {
    opening();
    const one = selection.length === 1 ? (selection[0] as string) : null;
    const at = whereEntryOpens(kind, one, await level.read(), parentOf);
    const opened = at.open === null ? undefined : d.setExpanded(at.open, true);
    state.entry = { parent: at.parent, place: placeFor(at.parent, at.place), fallback: null, ...at.tab, ...entryGroupAt(kind, one, state.landing.group, (id) => taskGroupIn(d.listRows.value, d.keyFor, id)) }; // [VIEW-18] ADR 212
    await Promise.all([opened, unfoldedFor(d, state.entry), d.loadTags()]); // [CMD-43] the existing tags, for completing `#`
    await drawParent(d);
  }

  /**
   * [UI-90] D85: reopens the entry where it was kept (`whereEntryReopens`), at `place` as the view places it, with the
   * title typed (`text`), its parent open.
   */
  async function reopenEntry(keptParent: string | null, place: EntryPlace, { text, previous, group }: KeptEntry) {
    opening();
    const top = await level.read();
    const { parent, tab } = whereEntryReopens(place, { parent: keptParent, ...(previous ? { previous } : {}) }, { top, drawn: (id) => taskShown(d.listRows.value, id), parentOf });
    const opened = parent ? d.setExpanded(parent, true) : undefined;
    state.entry = { parent, place: placeFor(parent, place), fallback: null, text, ...tab, ...(group !== undefined ? { group } : reopenedGroup(place, parent, state.landing.group, (id) => taskGroupIn(d.listRows.value, d.keyFor, id))) }; // B-166: kept, else worked out (text kept by an older version)
    await Promise.all([opened, unfoldedFor(d, state.entry), d.loadTags()]);
    await drawParent(d);
  }

  /**
   * [CMD-29] After the entry row's task was created: the row moves below it now, so the refresh draws
   * both at once; until the new row is in the list the entry row keeps exactly its old spot.
   */
  function followCreated(created: string, submitted: EntryRow) {
    made = created;
    if (state.entry !== submitted) return;
    const p = state.entry.parent;
    const was = entryRow.value;
    state.entry = { parent: p, place: placeFor(p, { after: created }), fallback: was ? { key: was.anchorKey, depth: was.depth } : null, previous: created, ...inGroupOf(state.entry) }; // B-166: its group, not the heading above it until the task is drawn
  }

  const quickEntry = quickEntryOf(d, entryRow);
  return { entryRow, quickEntry, entry: entryKeys(d, place, level.top), startEntry, reopenEntry, followCreated };
}

/** [CMD-36] What the entry row's quick entry needs, with core's askers for where the row is now (a repeat's plan, the group's option). */
function quickEntryOf(d: EntryDeps, entryRow: ComputedRef<{ anchorKey: string | null } | null>) {
  const { state } = d;
  /** [CMD-60] The previewer for where the entry row is: a new one when Tab or ⇧Tab moves it, or a refresh lands, so the line is worked out again. */
  const repeatPreview = computed(() => entryRepeatPreview(d, state.entry ? entryAt(state.entry) : { kind: 'top' }, state.outline));

  /** [CMD-29] The asker of the entry row's group's option: a new one when the row moves, its group changes or a refresh lands. */
  const groupValue = computed(() => entryGroupValuer(d, state.entry ? entryAt(state.entry) : { kind: 'top' }, entryGroupOf(state.entry, entryRow.value, d.listRows.value), state.outline));
  return computed(() => ({ properties: d.schema.value?.properties ?? [], tags: d.tagNames.value, today: state.today, weekStart: d.weekStart.value, workdays: d.workdays.value, timeFormat: d.timeFormat.value, repeatPreview: repeatPreview.value, groupValue: groupValue.value }));
}
