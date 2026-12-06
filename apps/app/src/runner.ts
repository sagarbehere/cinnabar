// Everything that reads or changes list state runs through one serial queue (ADR 053), so a fast
// typist's keys apply in order (bug pattern D). Only the store's entry points enqueue; code inside a
// job calls the store's internal functions directly. The queue is core's (`serial-queue.ts`, ADR 250
// decision 16); this wraps it with the app's busy timing and its command jobs.
import { StorageWriteError } from '@cinnabar/storage/adapter';
import {
  createSerialQueue,
  type ArgsFor,
  type ArgsThen,
  type BareCommandId,
  type BusyState,
  type CodeWords,
  type CommandEvent,
  type CommandId,
  type CoreContext,
  type JobName,
  type SerialQueue,
} from '@cinnabar/core';
import type { RunBy } from './screen-keys';
import type { AppState } from './state/app-state';
import type { listCursor } from '@cinnabar/ui/logic';
import type { Target } from './target';
import { NO_MEASURE, type JobMeasure } from './job-measure';

export { oneWaiting, type JobName } from '@cinnabar/core';

/** ADR 177 [UI-92]: when a job counts as slow, and who is told; the job in its turn is timed from its start. */
export interface BusyClock {
  afterMs: number;
  longMs: number;
  show: (state: BusyState) => void;
}

/** ADR 057, ADR 159: a step of the one refresh, added by the module whose data it loads; `label` names it in a slow job's line (ADR 223). */
export type OnRefresh = <N extends string>(label: CodeWords<N>, step: () => Promise<void> | void) => void;

export interface Runner extends SerialQueue {
  /** ADR 223: runs `step` as part of the job running now, its time added to that job's `label` (`JobMeasure`). */
  timed: JobMeasure['timed'];
}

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
 * ADR 053, ADR 177: core's serial queue, each job in its turn timed here: its slowness is `busy`'s to show, never a
 * fault. `after` runs at the end of every job, in its turn, whether the job succeeded or failed (what follows from the
 * state any job left, such as the selection's summary); its own failure is the job's.
 */
export function createRunner(o: {
  /** [UI-73] A failed job, by its name: the code's own words, which the diagnostic log may show (ADR 243 decision 3). */
  report: <N extends string>(error: unknown, job: JobName<N>) => void;
  busy: BusyClock;
  after?: () => Promise<void> | void;
  /** ADR 223, ADR 226: what each job waits on, for its listeners (a slow job's line, the ceilings); none: nothing measured. */
  measure?: JobMeasure;
}): Runner {
  const queue = createSerialQueue({ report: o.report, around: (job, name, failed) => runTimed(o, job, name, failed) });
  return { ...queue, timed: (o.measure ?? NO_MEASURE).timed };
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
