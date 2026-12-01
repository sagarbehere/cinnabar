// Everything that reads or changes list state runs through one serial queue (ADR 053), so a fast
// typist's keys apply in order (bug pattern D). Only the store's entry points enqueue; code inside a
// job calls the store's internal functions directly.
import { StorageWriteError } from '@cinnabar/storage/adapter';
import type {
  ArgsFor,
  ArgsThen,
  BareCommandId,
  BusyState,
  CodeWords,
  CommandEvent,
  CommandId,
  CoreContext,
} from '@cinnabar/core';
import type { RunBy } from './screen-keys';
import type { AppState } from './state/app-state';
import type { listCursor } from '@cinnabar/ui/logic';
import type { Target } from './target';
import { NO_MEASURE, type JobMeasure } from './job-measure';

/** ADR 177 [UI-92]: when a job counts as slow, and who is told; the job in its turn is timed from its start. */
export interface BusyClock {
  afterMs: number;
  longMs: number;
  show: (state: BusyState) => void;
}

/**
 * [UI-113] ADR 232 decision 7: what a job is named, which the diagnostic log may show: a command's id, or words the code
 * writes itself (`CodeWords`), never text a person typed.
 */
export type JobName<N extends string> = CodeWords<N> | CommandId;

/** ADR 057, ADR 159: a step of the one refresh, added by the module whose data it loads; `label` names it in a slow job's line (ADR 223). */
export type OnRefresh = <N extends string>(label: CodeWords<N>, step: () => Promise<void> | void) => void;

export interface Runner {
  /**
   * Runs `job` after every job queued before it; `name` is what a report says (a command's id or a
   * phrase). A job that fails is reported and its promise resolves to `undefined`, so no caller leaves
   * an unhandled rejection; a caller that needs the error (a form) catches it inside its job.
   */
  enqueue: <T, N extends string = string>(job: () => T | Promise<T>, name?: JobName<N>) => Promise<T | undefined>;
  /** Queues `job` for a caller that doesn't wait for it (a click, a timer); a failure is reported as above. */
  post: <N extends string>(job: () => unknown, name?: JobName<N>) => void;
  /**
   * ADR 159: runs `job` in its turn like any job, but its error is the caller's, not reported: for a caller with no
   * screen to report on, the store's start-up and the background wake's plan of reminders (its failure goes to the wake
   * log and to iOS, as a toast in the background would reach no one).
   */
  enqueueOrThrow: <T, N extends string>(job: () => T | Promise<T>, name: JobName<N>) => Promise<T>;
  /** Resolves once the queue is empty: every job queued so far, and every job those posted as they ran (R-440). */
  settled: () => Promise<void>;
  /**
   * ADR 233: how many jobs have been queued so far (a mark), and the mark of the oldest still unsettled, or null: a job
   * queued before a mark and still waiting has not done its writes yet.
   */
  queuedSoFar: () => number;
  oldestWaiting: () => number | null;
  /**
   * [CMD-28] B-160: inside a job, runs `dispatch` (a key typed ahead acting in its field, B-95), then, still in this
   * job's turn and in order, the jobs the field's handlers queued as it ran: so they come before the keys pressed after
   * it (an Enter's new task before a later Esc closes the row), not behind them.
   */
  within: (dispatch: () => void) => Promise<void>;
  /** ADR 223: runs `step` as part of the job running now, its time added to that job's `label` (`JobMeasure`). */
  timed: JobMeasure['timed'];
}

/** What a job queued without a name is called. */
const UNNAMED_JOB = 'a change';

/** A job in its turn: the busy signal shown while it runs long, `after` at its end, a failure `failed`'s. */
async function runTimed<T, F>(
  o: Parameters<typeof createRunner>[0],
  job: () => T | Promise<T>,
  name: string,
  failed: (error: unknown) => F,
): Promise<T | F> {
  let shown = false;
  const show = (state: BusyState) => {
    shown = true;
    o.busy.show(state);
  };
  const measure = o.measure ?? NO_MEASURE;
  measure.begin();
  const timers = [setTimeout(() => show('working'), o.busy.afterMs), setTimeout(() => show('long'), o.busy.longMs)];
  try {
    try {
      return await job();
    } finally {
      await o.after?.(); // a job that failed may have changed state before it threw
    }
  } catch (error) {
    return failed(error);
  } finally {
    timers.forEach(clearTimeout);
    measure.end(name, shown); // ADR 223: a job that showed the busy signal is reported
    if (shown) o.busy.show('idle');
  }
}

/**
 * ADR 053, ADR 177: one job at a time. A job is never released, however long it takes: the next starts only once
 * it has settled, and its slowness is `busy`'s to show, never a fault. `after` runs at the end of every job, in its
 * turn, whether the job succeeded or failed (R-319: what follows from the state any job left, such as the selection's
 * summary); its own failure is the job's.
 */
export function createRunner(o: {
  /** [UI-73] A failed job, by its name: the code's own words, which the diagnostic log may show (ADR 243 decision 3). */
  report: <N extends string>(error: unknown, job: JobName<N>) => void;
  busy: BusyClock;
  after?: () => Promise<void> | void;
  /** ADR 223, ADR 226: what each job waits on, for its listeners (a slow job's line, the ceilings); none: nothing measured. */
  measure?: JobMeasure;
}): Runner {
  let tail: Promise<unknown> = Promise.resolve();
  const caught = jobsWithin();
  let queued = 0;
  const waiting = new Set<number>(); // in the order queued: a Set keeps insertion order
  /** ADR 233: `result` counted as waiting from now until it settles. */
  const counted = <R>(result: Promise<R>): Promise<R> => {
    const mark = queued++;
    waiting.add(mark);
    const done = () => void waiting.delete(mark);
    result.then(done, done);
    return result;
  };
  /** `job` in the queue's order, timed from its turn; a failure is `failed`'s, inside the job's turn. */
  function inTurn<T, F>(job: () => T | Promise<T>, name: string, failed: (error: unknown) => F): Promise<T | F> {
    const run = () => runTimed(o, job, name, failed);
    const held = caught.hold(job, failed);
    if (held) return counted(held);
    const result = counted(tail.then(run));
    // arch-exception(catch-to-fallback): the order of jobs only; the error is `failed`'s (reported, or the caller's through the result)
    tail = result.catch(() => undefined); // a failed job never stops the queue
    return result;
  }
  /** A job in its turn; its failure reported, its promise resolving to undefined. */
  const enqueue = <T, N extends string>(job: () => T | Promise<T>, name?: JobName<N>): Promise<T | undefined> =>
    inTurn(job, name ?? UNNAMED_JOB, (error) => {
      if (name === undefined) o.report(error, UNNAMED_JOB);
      else o.report(error, name);
      return undefined;
    });
  const runner: Runner = {
    post(job, name) {
      const queued = enqueue(job, name);
      if (!caught.holding()) tail = queued; // the chain holds it: nothing floats, and it never rejects; one `within` holds is no part of the chain (review F1 of 043eabb)
    },
    enqueue,
    enqueueOrThrow: (job, name: string) =>
      inTurn(job, name, (error): never => {
        throw error;
      }),
    within: caught.within,
    timed: (o.measure ?? NO_MEASURE).timed,
    queuedSoFar: () => queued,
    oldestWaiting: () => waiting.values().next().value ?? null,
    async settled() {
      for (;;) {
        const seen = tail;
        await seen;
        if (seen === tail) return; // nothing was queued while it ran
      }
    },
  };
  return runner;
}

/**
 * [CMD-28] B-160: the runner's `within`: while its dispatch runs, `hold` keeps each job queued, to run once the dispatch
 * returns, in order, in the current job's turn; outside a dispatch it keeps nothing (the queue's tail takes the job).
 */
function jobsWithin() {
  let held: (() => Promise<void>)[] | null = null;
  return {
    /** Whether a dispatch is running: what is queued now is held, not chained. */
    holding: () => held !== null,
    /** `job` kept for the dispatch's end, its failure `failed`'s as in its own turn; undefined outside a dispatch. */
    hold<T, F>(job: () => T | Promise<T>, failed: (error: unknown) => F): Promise<T | F> | undefined {
      const into = held;
      if (!into) return undefined;
      return new Promise<T | F>((resolve, reject) => {
        into.push(async () => {
          try {
            resolve(await job());
          } catch (error) {
            try {
              resolve(failed(error));
            } catch (rethrown) {
              // enqueueOrThrow's: the caller's
              reject(rethrown);
            }
          }
        });
      });
    },
    async within(dispatch: () => void): Promise<void> {
      const outer = held;
      const mine: (() => Promise<void>)[] = [];
      held = mine;
      let thrown: { error: unknown } | null = null;
      try {
        dispatch();
      } catch (error) {
        thrown = { error }; // review F4 of 043eabb: what it queued before throwing still runs, so no promise is left unsettled
      } finally {
        held = outer;
      }
      for (const job of mine) await job();
      if (thrown) throw thrown.error;
    },
  };
}

/**
 * Posts `job` unless one posted through this is still waiting for its turn: so many calls in a row run it once, and a call
 * during the job posts another (R-481: the refresh's catch-up, the reminders' plan and recheck; review F2 of f8ad0af).
 */
export function oneWaiting<N extends string>(
  post: Runner['post'],
  job: () => Promise<void>,
  name: JobName<N>,
): () => void {
  let waiting = false;
  return () => {
    if (waiting) return;
    waiting = true;
    post(async () => {
      waiting = false;
      await job();
    }, name);
  };
}

/** A command and what follows it, as one job (ADR 053); see `commandJob`. */
export interface CommandJob {
  /** Runs the command; with `field`, it rethrows its error instead of toasting it. */
  run: () => Promise<void>;
  /** The words for a failed command ([UI-73]). */
  problem: (error: unknown) => string;
  /** On success, still inside the job, so no key runs between the command and this. */
  after?: () => unknown;
  /** A form's field: `null` when the command ran, else its problem (no toast then). */
  field?: (problem: string | null) => void;
  /** Whether or not it ran (reloading a list the form shows). */
  always?: () => unknown;
}

/** ADR 138: a call's arguments, which may be left out only when every command `K` names runs without; then its target. */
export type RunRest<K extends CommandId> = ArgsThen<K, Target>;
/** Queues a command on its target (`run` in `state/commands.ts`). */
export type QueueRun = <K extends CommandId>(id: K, ...rest: RunRest<K>) => Promise<void>;
/** A command and what follows it in one job (`runThen`). */
type QueueRunThen = <K extends CommandId>(
  id: K,
  args: ArgsFor<K>,
  o: Omit<CommandJob, 'run' | 'problem'>,
  target?: Target,
) => Promise<void>;
/** The same, inside the current job (`runThenNow`): for a form that decides its arguments at its turn. */
export type JobRunThen = QueueRunThen;
/** How `runNow` runs a command: its arguments and target; a form's (`rethrow`); the entry row's; what ran it. */
export type RunHow<K extends CommandId> = {
  target: Target;
  rethrow?: boolean;
  entry?: NonNullable<AppState['entry']>;
  by?: RunBy;
} & ([K] extends [BareCommandId] ? { args?: ArgsFor<K> } : { args: ArgsFor<K> });
/** Runs a command inside the current job (`runNow`). */
export type JobRun = <K extends CommandId>(id: K, how: RunHow<K>) => Promise<void>;
/** What a command made (its `created` event). */
export type Created = Extract<CommandEvent, { type: 'created' }>;
/** The same, resolving with what it made, if anything (`runNowCreated`): for a job that acts on it next (B-39). */
export type JobRunCreated = <K extends CommandId>(id: K, how: RunHow<K>) => Promise<Created | undefined>;

/** What a Settings section's module (`tag-list.ts`, `property-settings.ts`) reads and runs through (ADR 053). */
export interface SectionDeps {
  core: CoreContext;
  post: Runner['post'];
  run: QueueRun;
  runThen: QueueRunThen;
  /** ui's list cursor, injected. */
  listCursor: typeof listCursor;
}

/** The job for `CommandJob`: an error with no field to show it in goes to the queue, which reports it. */
export const commandJob = (o: CommandJob) => async (): Promise<void> => {
  try {
    await o.run();
    o.field?.(null);
    await o.after?.();
  } catch (e) {
    if (!o.field || e instanceof StorageWriteError) throw e; // [UI-73] storage's failure is the banner's, not the field's (Q72)
    o.field(o.problem(e));
  } finally {
    await o.always?.();
  }
};
