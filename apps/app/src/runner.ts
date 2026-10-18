// Everything that reads or changes list state runs through one serial queue (ADR 053), so a fast
// typist's keys apply in order (bug pattern D). Only the store's entry points enqueue; code inside a
// job calls the store's internal functions directly.
import type { CommandArgs, CommandId, CoreContext } from '@cinnabar/core';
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
  enqueue<T>(job: () => T | Promise<T>, name?: string): Promise<T | undefined>;
  /** Queues `job` for a caller that doesn't wait for it (a click, a timer); a failure is reported as above. */
  post(job: () => unknown, name?: string): void;
}

export function createRunner(o: { report: (error: unknown, job: string) => void; timeoutMs: number }): Runner {
  let tail: Promise<unknown> = Promise.resolve();
  const runner: Runner = {
    post(job, name) {
      tail = runner.enqueue(job, name); // the chain holds it: nothing floats, and it never rejects
    },
    enqueue<T>(job: () => T | Promise<T>, name = 'a change') {
      const run = async (): Promise<T | undefined> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const watchdog = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new StuckJobError(name, o.timeoutMs)), o.timeoutMs);
        });
        try {
          return await Promise.race([Promise.resolve().then(job), watchdog]);
        } catch (error) {
          o.report(error, name);
          return undefined;
        } finally {
          clearTimeout(timer);
        }
      };
      const result = tail.then(run); // run never rejects, so a failed job never stops the queue
      tail = result;
      return result;
    },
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

/** ADR 138: a call's arguments, which may be left out only when the command runs without; then its target. */
export type RunRest<K extends CommandId> = undefined extends CommandArgs[K] ? [args?: CommandArgs[K], target?: Target] : [args: CommandArgs[K], target?: Target];
/** Queues a command on its target (`run` in `state/commands.ts`). */
export type RunCommand = <K extends CommandId>(id: K, ...rest: RunRest<K>) => Promise<void>;
/** A command and what follows it in one job (`runThen`). */
export type RunCommandThen = <K extends CommandId>(id: K, args: CommandArgs[K], o: Omit<CommandJob, 'run' | 'problem'>, target?: Target) => Promise<void>;
/** How `runNow` runs a command: its arguments and target; a form's (`rethrow`); the entry row's; what ran it. */
export type RunHow<K extends CommandId> = { args?: CommandArgs[K]; target: Target; rethrow?: boolean; entry?: NonNullable<AppState['entry']>; by?: RunBy };
/** Runs a command inside the current job (`runNow`). */
export type RunCommandNow = <K extends CommandId>(id: K, how: RunHow<K>) => Promise<void>;

/** What a Settings section's module (`tag-list.ts`, `property-settings.ts`) reads and runs through (ADR 053). */
export interface SectionDeps {
  core: CoreContext;
  post: (job: () => unknown, name?: string) => void;
  run: RunCommand;
  runThen: RunCommandThen;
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
    if (!o.field) throw e;
    o.field(o.problem(e));
  } finally {
    await o.always?.();
  }
};
