// [CMD-47] ADR 053, ADR 250 decision 16: everything that reads or changes the account's state runs through one serial
// queue, so what was asked first is done first. The app's runner wraps it; it is in core so the agent's steps can too.
import type { CommandId } from './commands/args';
import type { CodeWords } from './log-detail';

/**
 * [UI-113] ADR 232 decision 7: what a job is named, which the diagnostic log may show: a command's id, or words the code
 * writes itself (`CodeWords`), never text a person typed.
 */
export type JobName<N extends string> = CodeWords<N> | CommandId;

export interface SerialQueue {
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
  /** Resolves once the queue is empty: every job queued so far, and every job those posted as they ran. */
  settled: () => Promise<void>;
  /**
   * ADR 233: how many jobs have been queued so far (a mark), and the mark of the oldest still unsettled, or null: a job
   * queued before a mark and still waiting has not done its writes yet.
   */
  queuedSoFar: () => number;
  oldestWaiting: () => number | null;
  /**
   * [CMD-28]: inside a job, runs `dispatch` (in the app, a key typed ahead acting in its field), then, still in this
   * job's turn and in order, the jobs the dispatch queued as it ran: so they come before the jobs queued after it (an
   * Enter's new task before a later Esc closes the row), not behind them.
   */
  within: (dispatch: () => void) => Promise<void>;
}

/** How one job runs in its turn: `job`'s result, or `failed`'s for its error (the app adds its busy timing around it). */
type InTurn = <T, F>(job: () => T | Promise<T>, name: string, failed: (error: unknown) => F) => Promise<T | F>;

/** What a job queued without a name is called. */
const UNNAMED_JOB = 'a change';

/** A job run as it is: its error handed to `failed`. */
const runPlain: InTurn = async (job, _name, failed) => {
  try {
    return await job();
  } catch (error) {
    return failed(error);
  }
};

/**
 * ADR 053, ADR 177: one job at a time. A job is never released, however long it takes: the next starts only once
 * it has settled. `around` runs each job in its turn (the app: the busy signal, the measure, and what follows every job,
 * whether it succeeded or failed); its own failure is the job's.
 */
export function createSerialQueue(o: {
  /** [UI-73] A failed job, by its name: the code's own words, which the diagnostic log may show (ADR 243 decision 3). */
  report: <N extends string>(error: unknown, job: JobName<N>) => void;
  around?: InTurn;
}): SerialQueue {
  const around = o.around ?? runPlain;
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
  /** `job` in the queue's order, run by `around` in its turn; a failure is `failed`'s, inside the job's turn. */
  function inTurn<T, F>(job: () => T | Promise<T>, name: string, failed: (error: unknown) => F): Promise<T | F> {
    const run = () => around(job, name, failed);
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
  return {
    post(job, name) {
      const queued = enqueue(job, name);
      if (!caught.holding()) tail = queued; // the chain holds it: nothing floats, and it never rejects; one `within` holds is no part of the chain
    },
    enqueue,
    enqueueOrThrow: (job, name: string) =>
      inTurn(job, name, (error): never => {
        throw error;
      }),
    within: caught.within,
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
}

/**
 * [CMD-28]: the queue's `within`: while its dispatch runs, `hold` keeps each job queued, to run once the dispatch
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
        thrown = { error }; // what it queued before throwing still runs, so no promise is left unsettled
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
 * during the job posts another (the refresh's catch-up, the reminders' plan and recheck).
 */
export function oneWaiting<N extends string>(
  post: SerialQueue['post'],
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
