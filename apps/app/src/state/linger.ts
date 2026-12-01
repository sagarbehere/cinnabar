// [UI-17] Tasks that stopped matching the view stay in place while a countdown runs: their state,
// their timers, when a countdown ends early, and which tasks start to leave (ADR 112).

import {
  addedToText,
  destinationsOf as taskDestinations,
  destinationText,
  drawnBranches,
  matchingIds,
  decodedTasksOf,
  listNeedsRepair,
  type CommandEvent,
  type CommandRegistry,
  type CoreContext,
  type Destination,
  type HeldRows,
  type Schema,
  type UndoEntry,
  type View,
} from '@cinnabar/core';
import type { Filter, Status } from '@cinnabar/filter';
import { COMPLETE_LINGER_MS, LINGER_MS, timerNow } from '@cinnabar/ui/logic';
import { watch as vueWatch, type ComputedRef, type ShallowRef } from 'vue';
import { type Runner, type OnRefresh } from '../runner';
import type { AppState, Linger } from './app-state';
import { heldIdsOf } from './held';
import { seriesHolding } from './series-hold';

/**
 * [CMD-33] The lingering tasks completed or reopened since they started to leave (by another device, or undone): their
 * countdown ends, so they go at once, or stay if they match again. One completed here lingers as a completion first
 * (`lingerIfLeft`), with its new status. A task with no status now (gone) is left to the other checks.
 */
export const statusChanged = (
  lingering: ReadonlyMap<string, Linger>,
  statuses: ReadonlyMap<string, Status>,
): string[] => [...lingering].filter(([id, l]) => statuses.has(id) && statuses.get(id) !== l.status).map(([id]) => id);

/** [CMD-33] ADR 242's amendment, decision 1: a task staying its 2 seconds (completed, reopened, a held row) is in the run. */
const inRun = (l: Linger) => l.kind !== 'countdown';

type Timings = { ms: (entry: Linger) => number; now: () => number; expired: (entries: Linger[]) => void };

/**
 * [CMD-33] ADR 242's amendment, decision 1: the run's one timer, for every task staying its 2 seconds. It pauses while
 * any of them is being edited, and starts the 2 seconds again for all when one joins (its `startedAt` still null) or
 * the pause ends; then they leave together.
 */
function runTimer(lingering: Map<string, Linger>, o: Timings) {
  let run: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    clearTimeout(run);
    run = undefined;
  };
  function sync(paused: (id: string) => boolean) {
    const members = [...lingering].filter(([, l]) => inRun(l));
    if (members.some(([id]) => paused(id))) {
      end();
      for (const [, l] of members) l.startedAt = null;
      return;
    }
    if (!members.some(([, l]) => l.startedAt === null)) return; // running, nobody new: no restart
    end();
    const at = o.now();
    for (const [, l] of members) l.startedAt = at;
    run = setTimeout(() => {
      run = undefined;
      const ending = [...lingering].filter(([, l]) => inRun(l));
      for (const [id] of ending) lingering.delete(id);
      o.expired(ending.map(([, l]) => l));
    }, o.ms(members[0]![1]));
  }
  return { sync, end };
}

/**
 * The lingering tasks' timers, for the tasks in `lingering`; `ms`: how long each kind's runs. [UI-17] Each countdown has
 * its own. [CMD-33] ADR 242's amendment, decision 1: the tasks staying their 2 seconds share the run's (`runTimer`): a
 * task that starts its 2 seconds starts them again for all, so a quick run of ticks leaves in one move when the person
 * pauses. `expired` is told of the tasks that left together.
 */
export function lingerTimers(lingering: Map<string, Linger>, o: Timings) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const run = runTimer(lingering, o);
  const pause = (id: string) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
  };
  const stop = (id: string) => {
    pause(id);
    lingering.delete(id);
    if (![...lingering.values()].some(inRun)) run.end(); // the last of the run gone (undone, reopened elsewhere)
  };
  /** [UI-17] A countdown pauses while its task is being edited and restarts from full after. */
  function syncCountdown(id: string, entry: Linger, paused: boolean) {
    if (paused && entry.startedAt !== null) {
      pause(id);
      entry.startedAt = null;
    } else if (!paused && entry.startedAt === null) {
      entry.startedAt = o.now();
      timers.set(
        id,
        setTimeout(() => {
          stop(id);
          o.expired([entry]);
        }, o.ms(entry)),
      );
    }
  }
  return {
    stop,
    stopAll: () => [...lingering.keys()].forEach(stop),
    /** [UI-17] Pauses the countdowns, and [CMD-33] the run, of tasks being edited, and (re)starts the others from full. */
    sync(paused: (id: string) => boolean) {
      for (const [id, entry] of lingering) if (!inRun(entry)) syncCountdown(id, entry, paused(id));
      run.sync(paused);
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
  /** [CMD-33] ADR 242: runs a load that moves rows the person didn't ask to move (`loading.ts`). */
  unasked: (cause: 'run' | 'countdown', job: () => Promise<void>) => Promise<void>;
  /** [UI-42] The sidebar's views in order, for where a task went. */
  sidebarViews: ComputedRef<{ inOrder: View[] }>;
  showToast: (message: string) => void;
  post: Runner['post'];
  textFocused: () => boolean;
  /** [UI-17] [CMD-33] How long a countdown, and a completion's stay, runs when an end-to-end test sets it (`?linger=`); else `LINGER_MS`, `COMPLETE_LINGER_MS`. */
  lingerMs: number | undefined;
  /** [CMD-61] Whether a step is still in this device's undo history: a held row's hold ends when its step isn't. */
  undo: { has: (handle: UndoEntry) => boolean };
}

/** [UI-46] [CMD-33] How a command's tasks linger when they stop matching ([CMD-61]'s hold follows from a completion's). */
type LingerKind = Exclude<Linger['kind'], 'series'>;

/**
 * The tasks a command may take out of the view, read before it runs, and how they linger if it does; [CMD-61] for a
 * completion, what is drawn of each repeating task it acts on, which a hold draws if it moves forward.
 */
export interface Watched {
  kind: LingerKind;
  ids: string[];
  drawn?: ReadonlyMap<string, HeldRows>;
}

/** [UI-42] Where tasks that left this view went, as the row's "→ …" shows it. */
function whereTasksWent(d: LingeringDeps) {
  /** Which of these tasks match a filter (in SQL, so lingering rows don't count as matches). */
  const matchingOf = async (filter: Filter, ids: readonly string[]): Promise<Set<string>> =>
    d.schema.value ? matchingIds(d.core, d.schema.value, filter, ids) : new Set();
  /** [CMD-33] The tasks' statuses now (rows load lazily, so `state.rows` may not hold them); no order needed (R-420, review 6's F1). */
  const statusesOf = async (s: Schema, ids: readonly string[]) =>
    new Map((await decodedTasksOf(d.core, s, ids)).map((r) => [r.id, r.status]));

  function placesOf(s: Schema, ids: readonly string[]): Promise<Map<string, Destination>> {
    return taskDestinations(d.core, s, ids, {
      views: d.sidebarViews.value.inOrder,
      from: d.view.value,
      narrowed: Boolean(d.state.quick?.applied),
    }); // [UI-42] sidebar order
  }
  async function destinationsOf(ids: readonly string[]): Promise<(id: string) => string> {
    const s = d.schema.value;
    const found = s ? await placesOf(s, ids) : new Map<string, Destination>();
    return (id) => destinationText(found.get(id) ?? { kind: 'none' }, d.core.clock);
  }
  return { matchingOf, statusesOf, destinationsOf };
}

/** [UI-46] [CMD-33] The tasks that left, marked as lingering where they are drawn now, each a countdown or a completion's. */
function markLeft(
  state: LingeringDeps['state'],
  left: readonly string[],
  o: {
    kind: LingerKind;
    statuses: Map<string, Status>;
    destinations: (id: string) => string;
    stop: (id: string) => void;
  },
) {
  const { kind, statuses, destinations, stop } = o;
  // Where it's drawn now, read from its own row: a parent drawn dimmed for context in another group is not where it is ([FILT-14])
  const own = state.outline.filter((i) => i.matched);
  const groupOf = new Map(own.map((i) => [i.id, i.groupValue] as const));
  const timeOf = new Map(own.flatMap((i) => (i.time !== undefined ? [[i.id, i.time] as const] : []))); // [VIEW-20] in the "At a set time" section
  const sortOf = new Map(own.flatMap((i) => (i.sortValues ? [[i.id, i.sortValues] as const] : []))); // [VIEW-11] its values in a sort by fields
  for (const id of left) {
    stop(id); // [CMD-33] a countdown that was running gives way
    const group = groupOf.get(id);
    const time = timeOf.get(id);
    const sort = sortOf.get(id);
    const times = {
      status: statuses.get(id) ?? 'open' /* gone meanwhile (another device): pruned as gone */,
      startedAt: null,
      ...(group !== undefined ? { group } : {}),
      ...(time !== undefined ? { time } : {}),
      ...(sort !== undefined ? { sort } : {}),
    };
    state.lingering.set(
      id,
      kind === 'countdown' ? { kind, destination: destinations(id), announced: true, ...times } : { kind, ...times },
    );
  }
}

/** Which tasks start to leave, and which stop: after an edit, a new task, a refresh. */
function leavingTasks(d: LingeringDeps, stop: (id: string) => void) {
  const { state } = d;
  const { matchingOf, statusesOf, destinationsOf } = whereTasksWent(d);
  const { holdSeries, endHolds } = seriesHolding({ ...d, matchingOf, stop }); // [CMD-61]

  /**
   * Drops tasks that match again (reopened, undone, edited) or no longer exist, and, [CMD-33], those completed or
   * reopened since they started to leave, by another device or an undo: they go at once, so the outline is drawn again;
   * [CMD-61] a held row by its own ends (`endHolds`).
   */
  async function pruneLingering() {
    const v = d.view.value;
    const s = d.schema.value;
    if (!state.lingering.size || !v || !s) return;
    const holdsEnded = await endHolds(s); // [CMD-61] a held row matching again, or not, stays: its own ends
    const ids = [...state.lingering].flatMap(([id, l]) => (l.kind === 'series' ? [] : [id]));
    const changed = statusChanged(state.lingering, await statusesOf(s, ids));
    changed.forEach(stop);
    if (changed.length || holdsEnded) await d.loadOutline();
    if (listNeedsRepair(s, v)) return; // [PROP-18]
    const matching = await matchingOf(d.shownFilter(v), ids);
    const present = new Set(state.outline.map((i) => i.id));
    for (const id of ids) if (matching.has(id) || !present.has(id)) stop(id);
  }

  /** [UI-42] A new task that doesn't match this view stays, marked with where it went. */
  async function lingerIfElsewhere(id: string, note: string | undefined) {
    const v = d.view.value;
    if (!v || !d.schema.value || (await matchingOf(d.shownFilter(v), [id])).has(id)) return;
    const destination = (await destinationsOf([id]))(id);
    state.lingering.set(id, {
      kind: 'countdown',
      destination,
      status: 'open',
      startedAt: null,
      ...(note ? { announced: true } : {}),
    }); // a new task is open
    await d.loadOutline();
  }

  /**
   * [UI-46] Of the tasks that matched before an edit, those that no longer do stay, marked with where they went;
   * [CMD-33] after a completion, those it completed or reopened stay as they are now, a running countdown's among them.
   */
  async function lingerIfLeft(watched: Watched, events: readonly CommandEvent[]) {
    const v = d.view.value;
    const s = d.schema.value;
    if (!v || !s || listNeedsRepair(s, v)) return; // [PROP-18]
    const { kind } = watched;
    const moved = kind === 'completion' ? await holdSeries(watched, events, v, s) : new Set<string>();
    const ids = watched.ids.filter((id) => !moved.has(id)); // [CMD-61] a series moved forward is held, or moves at once
    const matching = await matchingOf(d.shownFilter(v), ids);
    const notMatching = ids.filter((id) => !matching.has(id));
    const statuses = await statusesOf(s, notMatching);
    // a countdown already running stays unless this completion changed its task's status
    const left = notMatching.filter(
      (id) => !state.lingering.has(id) || state.lingering.get(id)?.status !== statuses.get(id),
    );
    if (!left.length) return;
    const destinations = kind === 'countdown' ? await destinationsOf(left) : () => '';
    markLeft(state, left, { kind, statuses, destinations, stop });
  }

  return { pruneLingering, lingerIfElsewhere, lingerIfLeft };
}

/** Before a command runs: which of the tasks the view shows it may take out of it, and how they linger. */
function watchedBefore(d: LingeringDeps) {
  const { state } = d;
  /** [UI-46] [CMD-33] How a task this command edits lingers when it stops matching, if it does: the command says (ADR 064). */
  function kindOf(id: string, args: unknown): LingerKind | null {
    const declared = d.registry.get(id)?.lingers;
    if (declared === 'completion') return 'completion';
    return (typeof declared === 'function' ? declared(args) : declared === true) ? 'countdown' : null;
  }

  /**
   * Before a command runs on `tasks`: the tasks it may take out of the view, if its tasks linger. The tasks the view
   * shows as matches, done ones included when it lists them; for a completion ([CMD-33]), the lingering ones too, and
   * its own tasks the list draws only as the parents of matches.
   */
  function watch(id: string, args: unknown, tasks: readonly string[]): Watched | null {
    const kind = kindOf(id, args);
    if (!kind) return null;
    const own = new Set(kind === 'completion' ? tasks : []);
    const ids = state.outline
      .filter(
        (i) =>
          (i.matched && !state.lingering.has(i.id)) ||
          (kind === 'completion' && state.lingering.has(i.id)) ||
          own.has(i.id),
      )
      .map((i) => i.id);
    // [CMD-61] what is drawn of each repeating task completed, in case it moves forward: its rows as drawn, taken now
    const repeating = new Set(tasks.filter((id) => state.rows.get(id)?.repeats === true));
    const drawn =
      kind === 'completion' && repeating.size
        ? drawnBranches(state.outline, repeating, heldIdsOf(state.lingering))
        : undefined;
    return { kind, ids, ...(drawn?.size ? { drawn } : {}) };
  }
  return watch;
}

/** [UI-17] [UI-42] [UI-46] Tasks that stop matching the open view: which start to leave, their countdowns, and when they go. */
export function createLingering(d: LingeringDeps) {
  const lingerMs = d.lingerMs ?? LINGER_MS; // [UI-17] one definition, in @cinnabar/ui
  const completeMs = d.lingerMs ?? COMPLETE_LINGER_MS; // [CMD-33] ADR 192; a test's `?linger=` sets it too, so its checks fit inside it (R-311)
  const { state } = d;
  function expireLinger(entries: Linger[]) {
    for (const entry of entries)
      if (entry.kind === 'countdown' && !entry.announced) d.showToast(addedToText(entry.destination));
    const cause = entries.some((e) => e.kind === 'countdown') ? 'countdown' : 'run'; // the run's, or a countdown's alone
    d.post(() => d.unasked(cause, d.loadOutline), 'Show the list'); // ADR 053; [CMD-33] ADR 242: rows whose time ended
  }
  const countdowns = lingerTimers(state.lingering, {
    ms: (e) => (e.kind === 'countdown' ? lingerMs : completeMs),
    now: timerNow,
    expired: expireLinger,
  }); // [CMD-61] a held row: a completion's time, in the run

  const watch = watchedBefore(d);

  /**
   * [UI-17] Countdowns pause only while the task is being edited: renamed, or selected while a
   * picker (or the repeat builder, [UI-102]) is open or a text field has focus. They restart from full.
   */
  function syncLingerTimers() {
    countdowns.sync(
      (id) =>
        state.editingId === id ||
        (state.selection.includes(id) && (state.picker !== null || state.repeatBuilder !== null || d.textFocused())),
    );
  }
  vueWatch(
    () => [
      [...state.lingering.entries()].map(([id, l]) => `${id}:${l.kind}:${l.status}`).join(),
      state.selection.join(),
      state.editingId,
      state.picker,
      state.repeatBuilder,
    ],
    syncLingerTimers,
    { flush: 'post' },
  );

  const leaving = leavingTasks(d, countdowns.stop);
  d.onRefresh('the tasks lingering', leaving.pruneLingering); // [UI-17]
  return {
    lingerMs,
    lingerIfElsewhere: leaving.lingerIfElsewhere,
    lingerIfLeft: leaving.lingerIfLeft,
    stopAll: countdowns.stopAll,
    watch,
    syncLingerTimers,
  };
}
