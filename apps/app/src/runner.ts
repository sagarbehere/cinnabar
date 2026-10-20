// Everything that reads or changes list state runs through one serial queue (ADR 053), so a fast
// typist's keys apply in order (bug pattern D). Only the store's entry points enqueue; code inside a
// job calls the store's internal functions directly.
import { StorageWriteError } from '@cinnabar/storage/adapter';
import type { ArgsFor, ArgsThen, BareCommandId, CommandId, CoreContext } from '@cinnabar/core';
import type { RunBy } from './screen-keys';
import type { AppState } from './state/app-state';
import type { listCursor } from '@cinnabar/ui/logic';
import type { Target } from './target';

/** A job the watchdog released after `timeoutMs`: only storage can leave one hanging that long. */
export class StuckJobError extends Error {
  readonly stuck = true;
  constructor(readonly job: string, timeoutMs: number) {
    super(`“${job}” didn’t finish within ${timeoutMs / 1000} s`);
  }
}

export interface Runner {
  /**
   * Runs `job` after every job queued before it; `name` is what a report says (a command's id or a
   * phrase). A job that fails is reported and its promise resolves to `undefined`, so no caller leaves
   * an unhandled rejection; a caller that needs the error (a form) catches it inside its job.
   */
  enqueue: <T>(job: () => T | Promise<T>, name?: string) => Promise<T | undefined>;
  /** Queues `job` for a caller that doesn't wait for it (a click, a timer); a failure is reported as above. */
  post: (job: () => unknown, name?: string) => void;
  /**
   * ADR 159: runs `job` in its turn like any job, but its error is the caller's, not reported, and no watchdog
   * releases it: the jobs behind it wait however long it takes (the store's start-up, on any size of account).
   */
  enqueueOrThrow: <T>(job: () => T | Promise<T>, name: string) => Promise<T>;
}

export function createRunner(o: { report: (error: unknown, job: string) => void; timeoutMs: number }): Runner {
  let tail: Promise<unknown> = Promise.resolve();
  /** `job` in the queue's order, under the watchdog when `watched`; a failure is `failed`'s, inside the job's turn. */
  function inTurn<T, F>(job: () => T | Promise<T>, name: string, failed: (error: unknown) => F, watched = true): Promise<T | F> {
    const run = async (): Promise<T | F> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const watchdog = new Promise<never>((_, reject) => {
        if (watched) timer = setTimeout(() => reject(new StuckJobError(name, o.timeoutMs)), o.timeoutMs);
      });
      try {
        return await Promise.race([Promise.resolve().then(job), watchdog]);
      } catch (error) {
        return failed(error);
      } finally {
        clearTimeout(timer);
      }
    };
    const result = tail.then(run);
    // arch-exception(catch-to-fallback): the order of jobs only; the error is `failed`'s (reported, or the caller's through the result)
    tail = result.catch(() => undefined); // a failed job never stops the queue
    return result;
  }
  const runner: Runner = {
    post(job, name) {
      tail = runner.enqueue(job, name); // the chain holds it: nothing floats, and it never rejects
    },
    enqueue: (job, name = 'a change') => inTurn(job, name, (error) => {
      o.report(error, name);
      return undefined;
    }),
    enqueueOrThrow: (job, name) => inTurn(job, name, (error): never => {
      throw error;
    }, false),
  };
  return runner;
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
type QueueRunThen = <K extends CommandId>(id: K, args: ArgsFor<K>, o: Omit<CommandJob, 'run' | 'problem'>, target?: Target) => Promise<void>;
/** The same, inside the current job (`runThenNow`): for a form that decides its arguments at its turn. */
export type JobRunThen = QueueRunThen;
/** How `runNow` runs a command: its arguments and target; a form's (`rethrow`); the entry row's; what ran it. */
export type RunHow<K extends CommandId> = { target: Target; rethrow?: boolean; entry?: NonNullable<AppState['entry']>; by?: RunBy } & ([K] extends [BareCommandId] ? { args?: ArgsFor<K> } : { args: ArgsFor<K> });
/** Runs a command inside the current job (`runNow`). */
export type JobRun = <K extends CommandId>(id: K, how: RunHow<K>) => Promise<void>;

/** What a Settings section's module (`tag-list.ts`, `property-settings.ts`) reads and runs through (ADR 053). */
export interface SectionDeps {
  core: CoreContext;
  post: (job: () => unknown, name?: string) => void;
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
