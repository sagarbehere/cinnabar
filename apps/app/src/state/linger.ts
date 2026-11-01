// [UI-17] Tasks that stopped matching the view stay in place while a countdown runs: their state,
// their timers, when a countdown ends early, and which tasks start to leave (ADR 112).

import { addedToText, destinationsOf as taskDestinations, destinationText, matchingIds, queryTasks, viewNeedsRepair, type CommandRegistry, type CoreContext, type Destination, type Schema, type View } from '@cinnabar/core';
import type { Filter, Status } from '@cinnabar/filter';
import { formatDayDate, LINGER_MS, timerNow } from '@cinnabar/ui/logic';
import { watch, type ComputedRef, type ShallowRef } from 'vue';
import type { Runner } from '../runner';
import type { AppState, Linger } from './app-state';
import type { OnRefresh } from './loading';

/**
 * [CMD-33] The lingering tasks completed or reopened since they started to leave: their countdown
 * ends, so they go at once. A task with no status now (gone) is left to the other checks.
 */
export const statusChanged = (lingering: ReadonlyMap<string, Linger>, statuses: ReadonlyMap<string, Status>): string[] =>
  [...lingering].filter(([id, l]) => statuses.has(id) && statuses.get(id) !== l.status).map(([id]) => id);

/** The countdowns' timers, for the lingering tasks in `lingering`. */
export function lingerTimers(lingering: Map<string, Linger>, o: { ms: number; now: () => number; expired: (entry: Linger) => void }) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const pause = (id: string) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
  };
  const stop = (id: string) => {
    pause(id);
    lingering.delete(id);
  };
  return {
    stop,
    stopAll: () => [...lingering.keys()].forEach(stop),
    /** [UI-17] Pauses the countdowns of tasks being edited and (re)starts the others from full. */
    sync(paused: (id: string) => boolean) {
      for (const [id, entry] of lingering) {
        if (paused(id) && entry.startedAt !== null) {
          pause(id);
          entry.startedAt = null;
        } else if (!paused(id) && entry.startedAt === null) {
          entry.startedAt = o.now();
          timers.set(id, setTimeout(() => {
            stop(id);
            o.expired(entry);
          }, o.ms));
        }
      }
    },
  };
}

export interface LingeringDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  registry: CommandRegistry;
  /** [UI-59] What the list shows: the view's filter, narrowed by the quick filter. */
  shownFilter: (v: View) => Filter;
  loadOutline: () => Promise<void>;
  /** [UI-42] The sidebar's views in order, for where a task went. */
  sidebarViews: ComputedRef<{ inOrder: View[] }>;
  showToast: (message: string) => void;
  post: Runner['post'];
  textFocused: () => boolean;
  /** [UI-17] How long a countdown runs, when an end-to-end test shortens it; else `LINGER_MS`. */
  lingerMs: number | undefined;
}

/** [UI-42] Where tasks that left this view went, as the row's "→ …" shows it. */
function whereTasksWent(d: LingeringDeps) {
  /** Which of these tasks match a filter (in SQL, so lingering rows don't count as matches). */
  const matchingOf = async (filter: Filter, ids: readonly string[]): Promise<Set<string>> => (d.schema.value ? matchingIds(d.core, d.schema.value, filter, ids) : new Set());
  /** [CMD-33] The tasks' statuses now (rows load lazily, so `state.rows` may not hold them). */
  const statusesOf = async (s: Schema, ids: readonly string[]) => new Map((await queryTasks(d.core, s, { ids: [...ids] })).map((r) => [r.id, r.status]));

  function placesOf(s: Schema, ids: readonly string[]): Promise<Map<string, Destination>> {
    return taskDestinations(d.core, s, ids, { views: d.sidebarViews.value.inOrder, from: d.view.value, narrowed: Boolean(d.state.quick?.applied) }); // [UI-42] sidebar order
  }
  async function destinationsOf(ids: readonly string[]): Promise<(id: string) => string> {
    const s = d.schema.value;
    const found = s ? await placesOf(s, ids) : new Map<string, Destination>();
    return (id) => destinationText(found.get(id) ?? { kind: 'none' }, (date) => formatDayDate(date, d.state.today));
  }
  return { matchingOf, statusesOf, destinationsOf };
}

/** Which tasks start to leave, and which stop: after an edit, a new task, a refresh. */
function leavingTasks(d: LingeringDeps, stop: (id: string) => void) {
  const { state } = d;
  const { matchingOf, statusesOf, destinationsOf } = whereTasksWent(d);

  /**
   * Drops tasks that match again (reopened, undone, edited) or no longer exist, and, [CMD-33], those
   * completed or reopened since they started to leave: they go at once, so the outline is drawn again.
   */
  async function pruneLingering() {
    const v = d.view.value;
    const s = d.schema.value;
    if (!state.lingering.size || !v || !s) return;
    const ids = [...state.lingering.keys()];
    const changed = statusChanged(state.lingering, await statusesOf(s, ids));
    changed.forEach(stop);
    if (changed.length) await d.loadOutline();
    if (viewNeedsRepair(s, v)) return; // [PROP-18]
    const matching = await matchingOf(d.shownFilter(v), ids);
    const present = new Set(state.outline.map((i) => i.id));
    for (const id of ids) if (matching.has(id) || !present.has(id)) stop(id);
  }

  /** [UI-42] A new task that doesn't match this view stays, marked with where it went. */
  async function lingerIfElsewhere(id: string, note: string | undefined) {
    const v = d.view.value;
    if (!v || !d.schema.value || (await matchingOf(d.shownFilter(v), [id])).has(id)) return;
    const destination = (await destinationsOf([id]))(id);
    state.lingering.set(id, { destination, status: 'open', startedAt: null, ...(note ? { announced: true } : {}) }); // a new task is open
    await d.loadOutline();
  }

  /** [UI-46] Of the tasks that matched before an edit, those that no longer do stay, marked with where they went. */
  async function lingerIfLeft(ids: readonly string[]) {
    const v = d.view.value;
    const s = d.schema.value;
    if (!v || !s || viewNeedsRepair(s, v)) return; // [PROP-18]
    const matching = await matchingOf(d.shownFilter(v), ids);
    const left = ids.filter((id) => !matching.has(id));
    if (!left.length) return;
    const destinations = await destinationsOf(left);
    const statuses = await statusesOf(s, left); // the edit left them unchanged (completing never lingers)
    const groupOf = new Map(state.outline.map((i) => [i.id, i.groupValue] as const)); // where it's drawn now
    for (const id of left) {
      const group = groupOf.get(id);
      state.lingering.set(id, { destination: destinations(id), status: statuses.get(id) ?? 'open' /* gone meanwhile (another device): pruned as gone */, startedAt: null, announced: true, ...(group !== undefined ? { group } : {}) });
    }
  }

  return { pruneLingering, lingerIfElsewhere, lingerIfLeft };
}

/** [UI-17] [UI-42] [UI-46] Tasks that stop matching the open view: which start to leave, their countdowns, and when they go. */
export function createLingering(d: LingeringDeps) {
  const lingerMs = d.lingerMs ?? LINGER_MS; // [UI-17] one definition, in @cinnabar/ui
  const { state } = d;
  function expireLinger(entry: Linger) {
    if (!entry.announced) d.showToast(addedToText(entry.destination));
    d.post(() => d.loadOutline(), 'Show the list'); // ADR 053
  }
  const countdowns = lingerTimers(state.lingering, { ms: lingerMs, now: timerNow, expired: expireLinger });

  /** [UI-46] Whether a task this command edits lingers when it stops matching: the command says (ADR 064). */
  function lingers(id: string, args: unknown): boolean {
    const declared = d.registry.get(id)?.lingers;
    return typeof declared === 'function' ? declared(args) : declared === true;
  }

  /** The tasks the view shows as matches, done ones included when it lists them (not lingering ones). */
  const matchedInView = () => state.outline.filter((i) => i.matched && !state.lingering.has(i.id)).map((i) => i.id);

  /**
   * [UI-17] Countdowns pause only while the task is being edited: renamed, or selected while a
   * picker is open or a text field has focus. They restart from full.
   */
  function syncLingerTimers() {
    countdowns.sync((id) => state.editingId === id || (state.selection.includes(id) && (state.picker !== null || d.textFocused())));
  }
  watch(() => [[...state.lingering.keys()].join(), state.selection.join(), state.editingId, state.picker], syncLingerTimers, { flush: 'post' });

  const leaving = leavingTasks(d, countdowns.stop);
  d.onRefresh(leaving.pruneLingering); // [UI-17]
  return { lingerMs, lingerIfElsewhere: leaving.lingerIfElsewhere, lingerIfLeft: leaving.lingerIfLeft, stopAll: countdowns.stopAll, lingers, matchedInView, syncLingerTimers };
}
