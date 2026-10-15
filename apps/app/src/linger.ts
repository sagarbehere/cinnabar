// [UI-17] Tasks that stopped matching the view stay in place while a countdown runs: their state,
// their timers, and when a countdown ends early.

import type { Status } from '@cinnabar/filter';

/** [UI-17] A task that stopped matching the view, kept in place until its countdown ends. */
export interface Linger {
  /** [UI-42] Where it went, e.g. "Upcoming · Tue 29 Sep". */
  destination: string;
  /** Whether a toast already explained it (then none when the countdown ends). */
  announced?: boolean;
  /** When the running countdown started; null while paused (being edited). */
  startedAt: number | null;
  /** [UI-17] The date group it was drawn in when it started to leave, so it stays in place. */
  group?: string | null;
  /** [CMD-33] Its status when it started to leave. */
  status: Status;
}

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
