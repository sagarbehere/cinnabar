// [UI-113] ADR 223 (its amendment of 2026-11-23), ADR 226: what each queued job waited on, the one recorder of a job's
// cost. The runner says when a job begins and ends; everything a job waits on that can be slow (a step of the refresh, a
// database query or write, a call to the OS's notification centre) is timed through `timed`, under its label; the page's
// hiding is noted, as iOS freezes a hidden app with its job. Its listeners hear every job: a slow one's line in the
// diagnostic log (iOS), the ceilings (dev builds, ADR 186); and each job and step is a User Timing entry.
import { plural } from '@cinnabar/core';
import { timerNow } from '@cinnabar/ui/logic';
import type { LocalState, StorageAdapter } from '@cinnabar/storage/adapter';
import type { Notifier } from './notifier';

/** How long a label's steps took in a job, and how many there were. */
interface StepTime {
  ms: number;
  count: number;
}

/** A job as it ended: its name, its time, how much of it the app was hidden, what it waited on. */
export interface SlowJob {
  name: string;
  ms: number;
  /** How much of `ms` the app was hidden. */
  hiddenMs: number;
  steps: ReadonlyMap<string, StepTime>;
}

/** ADR 226: a job as its listeners hear it: as it begins, and as it ends (`slow`: it showed [UI-92]'s busy signal). */
export interface JobListener {
  begun?: () => void;
  ended: (job: SlowJob & { slow: boolean }) => void;
}

/** The label a database query is timed under: what ADR 186's ceiling counts. */
export const DATABASE_STEP = 'the database';

/**
 * ADR 226 decision 1: where each job and step is drawn, on the page's own timeline (`performance`'s User Timing), by its
 * own clock (`now`): the measure's sums keep the wall clock, which runs on while the device sleeps (review F2 of d8f2833).
 */
export interface Timeline {
  now: () => number;
  measure: (name: string, start: number, end: number) => void;
  /** Every entry made, once the job has ended: they were drawn as made, and would otherwise grow. */
  clear: () => void;
}

/** The page's User Timing, on `performance.now()`'s clock. */
const PAGE_TIMELINE: Timeline = {
  now: () => performance.now(),
  measure: (name, start, end) => void performance.measure(name, { start, end }),
  clear: () => performance.clearMeasures(),
};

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

/** No measure: where nothing listens (a production build in a browser or on the Mac). */
export const NO_MEASURE: JobMeasure = {
  timed: (_label, step) => step(),
  begin: () => undefined,
  end: () => undefined,
  hidden: () => undefined,
  shown: () => undefined,
};

/**
 * The measure: `listeners` hear every job as it begins and ends, `timeline` (if any) gets each job and step; `now` the
 * wall clock in milliseconds, what the sums and the hidden time are counted in.
 */
export function jobMeasure(o: {
  now: () => number;
  listeners: readonly JobListener[];
  timeline?: Timeline;
}): JobMeasure {
  let steps: Map<string, StepTime> | null = null;
  let started = 0;
  let drawnStart = 0;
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
      const drawnFrom = o.timeline?.now() ?? 0;
      const before = into.get(label) ?? { ms: 0, count: 0 };
      into.set(label, { ms: before.ms, count: before.count + 1 }); // counted as it starts, in the job it starts in (review F3 of d8f2833)
      try {
        return await step();
      } finally {
        const to = o.now();
        const had = into.get(label) ?? { ms: 0, count: 0 };
        into.set(label, { ms: had.ms + to - from, count: had.count });
        o.timeline?.measure(label, drawnFrom, o.timeline.now());
      }
    },
    begin() {
      steps = new Map();
      started = o.now();
      drawnStart = o.timeline?.now() ?? 0;
      hiddenAtStart = hiddenSoFar();
      o.listeners.forEach((l) => l.begun?.());
    },
    end(name, slow) {
      const done = steps;
      steps = null;
      if (!done) return;
      const to = o.now();
      o.timeline?.measure(`job: ${name}`, drawnStart, o.timeline.now());
      o.timeline?.clear();
      const job = { name, ms: to - started, hiddenMs: hiddenSoFar() - hiddenAtStart, steps: done, slow };
      o.listeners.forEach((l) => l.ended(job));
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

/**
 * ADR 226 decision 2: the store's one measure, for every listener given (a slow job's line on iOS, the ceilings in a dev
 * build), each job and step also on the page's timeline; with no listener, nothing is measured (`NO_MEASURE`).
 */
export function measureFor(
  listeners: readonly (JobListener | undefined)[],
  timeline: Timeline = PAGE_TIMELINE,
): JobMeasure {
  const heard = listeners.filter((l): l is JobListener => l !== undefined);
  return heard.length ? jobMeasure({ now: timerNow, listeners: heard, timeline }) : NO_MEASURE;
}

/** The store's storage, each query and write timed in the job that makes it ("the database", "writing"). */
export function measuredStorage(storage: StorageAdapter, measure: JobMeasure): StorageAdapter {
  if (measure === NO_MEASURE) return storage;
  return {
    ...storage,
    // arch-exception(storage-outside-core): times core's queries as they pass to storage; it runs none of its own
    query: (q) => measure.timed(DATABASE_STEP, () => storage.query(q)),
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
