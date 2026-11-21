// [CMD-61] ADR 204 decisions 21–23: a repeating task completed and moved forward is held, drawn as it was, where it was,
// until its 2 seconds end (`linger.ts`'s timers), its step leaves this device's history, or a held row changes after it (D161).
import {
  decodedTasksOf,
  type CommandEvent,
  type CoreContext,
  type HeldRows,
  type Schema,
  type UndoEntry,
  type View,
} from '@cinnabar/core';
import type { Filter } from '@cinnabar/filter';
import { markRaw, toRaw } from 'vue';
import type { AppState } from './app-state';
import { heldIdsOf, seriesHolds } from './held';

/** What holding a series needs: the lingering tasks' module's deps, its matching, and its way to end one. */
interface SeriesHoldDeps {
  state: AppState;
  core: CoreContext;
  /** [UI-59] What the list shows: the view's filter, narrowed by the quick filter. */
  shownFilter: (v: View) => Filter;
  /** Which of these tasks match a filter. */
  matchingOf: (filter: Filter, ids: readonly string[]) => Promise<Set<string>>;
  /** Whether a step is still in this device's undo history. */
  undo: { has: (handle: UndoEntry) => boolean };
  /** Ends a task's lingering, its timer with it. */
  stop: (id: string) => void;
}

/** [UI-104] The `series` event of a step that completed tasks, if it moved a series. */
type CompletedStep = Extract<CommandEvent, { type: 'series'; step: 'completed' }>;
const completedStep = (events: readonly CommandEvent[]) =>
  events.find((e): e is CompletedStep => e.type === 'series' && e.step === 'completed');

/** A held task's rows as drawn when it was held, those the step completed checked. */
function heldRowsOf(state: AppState, held: HeldRows, completed: ReadonlySet<string>) {
  return new Map(
    held.items.flatMap((i) => {
      const row = state.rows.get(i.id);
      return row
        ? [[i.id, completed.has(i.id) ? { ...toRaw(row), status: 'done' as const } : toRaw(row)] as const]
        : []; // a row not loaded is out of sight
    }),
  );
}

/** [CMD-61] Holding the tasks a completion moved forward, and ending their holds. */
export function seriesHolding(d: SeriesHoldDeps) {
  const { state, matchingOf, stop } = d;
  /**
   * [CMD-61] ADR 204 decisions 21 and 23: each task the step moved forward is held, drawn as it was (`watched.drawn`), the
   * rows it completed checked; not where its done copy shows, which is then the checked row. Returns the tasks it moved
   * and every row it holds: none of them lingers otherwise.
   */
  async function holdSeries(
    { drawn }: { drawn?: ReadonlyMap<string, HeldRows> | undefined },
    events: readonly CommandEvent[],
    v: View,
    s: Schema,
  ): Promise<Set<string>> {
    const step = completedStep(events);
    if (!step) return new Set();
    const moved = step.asked.flatMap((c) => (c.outcome === 'advanced' ? [c] : []));
    const copiesShown = await matchingOf(
      d.shownFilter(v),
      moved.map((c) => c.copy),
    );
    const completed = new Set([...step.asked.map((c) => c.id), ...step.others]);
    const heldIds = moved.flatMap((c) => drawn?.get(c.id)?.items.map((i) => i.id) ?? []);
    const after = await stampsOf(s, heldIds); // as the step left them: a change since, another device's or a later command's here, ends the hold (D161)
    for (const c of moved) {
      const held = drawn?.get(c.id);
      if (!held || copiesShown.has(c.copy)) continue;
      const rows = heldRowsOf(state, held, completed);
      stop(c.id); // a countdown that was running gives way
      state.lingering.set(c.id, {
        kind: 'series',
        status: 'open',
        startedAt: null,
        hold: markRaw({
          handle: step.handle,
          held,
          rows,
          stamps: new Map(held.items.map((i) => [i.id, after.get(i.id) ?? ''])),
        }),
      });
    }
    return new Set([
      ...moved.map((c) => c.id),
      ...seriesHolds(state.lingering).flatMap(([, h]) => h.held.items.map((i) => i.id)),
    ]);
  }

  /**
   * [CMD-61] Each task's `updated_at` now (none: gone). A reasoned exception to §3's "a counter or an identity" (R-471, D161):
   * the change tracker counts changes for the whole account, not per row, and Evolu's change stamp moves with every write
   * to the row, from this device or another. It misses only a write whose stamp doesn't win (another device's older edit,
   * arriving late, of a column this step didn't write), whose value then shows when the hold's 2 seconds end anyway.
   */
  const stampsOf = async (s: Schema, ids: readonly string[]) =>
    new Map((await decodedTasksOf(d.core, s, ids)).map((r) => [r.id, r.updated_at]));

  /**
   * [CMD-61] ADR 204 decision 22: the holds whose step left this device's history (undone, taken back), or one of whose
   * rows changed since the step (another device, or a later command here, D161), end, with every hold of that step. Whether any did.
   */
  async function endHolds(s: Schema): Promise<boolean> {
    const holds = seriesHolds(state.lingering);
    if (!holds.length) return false;
    const now = await stampsOf(s, [...heldIdsOf(state.lingering)]);
    const ended = new Set<UndoEntry>();
    for (const [, h] of holds) {
      if (!d.undo.has(h.handle) || [...h.stamps].some(([id, at]) => (now.get(id) ?? '') !== at)) ended.add(h.handle);
    }
    const stopped = holds.filter(([, h]) => ended.has(h.handle)).map(([id]) => id);
    stopped.forEach(stop);
    return stopped.length > 0;
  }

  return { holdSeries, endHolds };
}
