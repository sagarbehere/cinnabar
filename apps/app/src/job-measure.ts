// [UI-113] ADR 223 (its amendment of 2026-11-23): what each queued job waited on, for a slow job's line in the diagnostic
// log. The runner says when a job begins and ends; everything a job waits on that can be slow (a step of the refresh, a
// database query or write, a call to the OS's notification centre) is timed through `timed`, under its label; the page's
// hiding is noted, as iOS freezes a hidden app with its job.
import { plural } from '@cinnabar/core';
import type { LocalState, StorageAdapter } from '@cinnabar/storage/adapter';
import type { Notifier } from './notifier';

/** How long a label's steps took in a job, and how many there were. */
interface StepTime {
  ms: number;
  count: number;
}

/** A job that showed [UI-92]'s busy signal, as it ended. */
export interface SlowJob {
  name: string;
  ms: number;
  /** How much of `ms` the app was hidden. */
  hiddenMs: number;
  steps: ReadonlyMap<string, StepTime>;
}

export interface JobMeasure {
  /** Runs `step`, its time added to `label` in the job running now; outside a job, just runs it. */
  timed: <T>(label: string, step: () => Promise<T>) => Promise<T>;
  /** The runner: a job begins (one at a time). */
  begin: () => void;
  /** The runner: the job ends; `slow` when it showed the busy signal, which is when it is reported. */
  end: (name: string, slow: boolean) => void;
  /** The page hidden and shown again (`PageLife`). */
  hidden: () => void;
  shown: () => void;
}

/** No measure: where nothing reads the lines (every host but iOS). */
export const NO_MEASURE: JobMeasure = {
  timed: (_label, step) => step(),
  begin: () => undefined,
  end: () => undefined,
  hidden: () => undefined,
  shown: () => undefined,
};

/** The measure, `report` hearing each slow job; `now` the clock in milliseconds. */
export function jobMeasure(o: { now: () => number; report: (job: SlowJob) => void }): JobMeasure {
  let steps: Map<string, StepTime> | null = null;
  let started = 0;
  let hiddenAt: number | null = null;
  let hiddenTotal = 0;
  /** All the time the app has been hidden, up to now. */
  const hiddenSoFar = () => hiddenTotal + (hiddenAt === null ? 0 : o.now() - hiddenAt);
  let hiddenAtStart = 0;
  return {
    async timed(label, step) {
      const into = steps;
      if (!into) return step();
      const from = o.now();
      try {
        return await step();
      } finally {
        const had = into.get(label) ?? { ms: 0, count: 0 };
        into.set(label, { ms: had.ms + o.now() - from, count: had.count + 1 });
      }
    },
    begin() {
      steps = new Map();
      started = o.now();
      hiddenAtStart = hiddenSoFar();
    },
    end(name, slow) {
      const done = steps;
      steps = null;
      if (slow && done) o.report({ name, ms: o.now() - started, hiddenMs: hiddenSoFar() - hiddenAtStart, steps: done });
    },
    hidden() {
      hiddenAt ??= o.now();
    },
    shown() {
      if (hiddenAt === null) return;
      hiddenTotal += o.now() - hiddenAt;
      hiddenAt = null;
    },
  };
}

/** The store's storage, each query and write timed in the job that makes it ("the database", "writing"). */
export function measuredStorage(storage: StorageAdapter, measure: JobMeasure): StorageAdapter {
  if (measure === NO_MEASURE) return storage;
  return {
    ...storage,
    // arch-exception(storage-outside-core): times core's queries as they pass to storage; it runs none of its own
    query: (q) => measure.timed('the database', () => storage.query(q)),
    // arch-exception(storage-outside-core): times core's writes as they pass to storage; it makes none of its own
    mutate: (ops) => measure.timed('writing', () => storage.mutate(ops)),
  };
}

/**
 * The store's device-local values ([DATA-13]: the switches, kept text), each read and write timed in the job that makes it
 * ("this device's values", "keeping on this device"), and a turn of `oneAtATime` with what it runs ("this device's values,
 * one window at a time"): review F1 of 9c9fb93, as the reminders' job begins with such a read.
 */
export function measuredLocalState(local: LocalState, measure: JobMeasure): LocalState {
  if (measure === NO_MEASURE) return local;
  return {
    ...local,
    get: (key) => measure.timed("this device's values", () => local.get(key)),
    set: (key, value) => measure.timed('keeping on this device', () => local.set(key, value)),
    oneAtATime: (job) => measure.timed("this device's values, one window at a time", () => local.oneAtATime(job)),
  };
}

/** The store's notifier, each call to the OS timed in the job that makes it, under the OS's name ("iOS: schedule 12 reminders"). */
export function measuredNotifier(notifier: Notifier | null, measure: JobMeasure): Notifier | null {
  if (!notifier || measure === NO_MEASURE) return notifier;
  const os = notifier.os;
  const reminders = (n: number) => plural(n, 'reminder', 'reminders');
  return {
    ...notifier,
    permission: () => measure.timed(`${os}: permission`, () => notifier.permission()),
    held: () => measure.timed(`${os}: what it holds`, () => notifier.held()),
    schedule: (items) => measure.timed(`${os}: schedule ${reminders(items.length)}`, () => notifier.schedule(items)),
    cancel: (ids) => measure.timed(`${os}: cancel ${reminders(ids.length)}`, () => notifier.cancel(ids)),
  };
}

/** The store's surface with the page hidden and shown also told to the measure, as iOS freezes a hidden app's job. */
export function heardHiding<S extends { pageHidden: () => void; pageShown: () => void }>(
  surface: S,
  measure: JobMeasure,
): S {
  return {
    ...surface,
    pageHidden: () => (measure.hidden(), surface.pageHidden()),
    pageShown: () => (measure.shown(), surface.pageShown()),
  };
}
