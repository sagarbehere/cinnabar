// [UI-73] Where an error is shown (ADR 052): the window only without a database, a banner for a
// storage error while running, and a toast or a field for a command's error.
import { CoreError, couldNotFinish, errorDetail, type FatalProblem } from '@cinnabar/core';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { failureKind } from '@cinnabar/storage/failure-words';
import type { HeldLog } from './held-log';
import type { JobName } from './runner';

export interface Problems {
  /** No database to use: the window shows only this. */
  fatal: { kind: FatalProblem; reason?: string } | null;
  /** A storage error while running: the banner stays until the app restarts. */
  banner: boolean;
}

export const NO_PROBLEMS: Problems = { fatal: null, banner: false };

/** The one place product code writes to the console (`no-console`, ADR 134): through the three functions below. */
const logRaw = (...parts: unknown[]): void => console.error(...parts);

/** [UI-113] The page's held writer of the diagnostic log, once the page knows its host (`main.ts`); none before, or without a log. */
let held: HeldLog | null = null;

/**
 * [UI-113] ADR 243 decision 3: where reported errors write their lines, set once by `main.ts` as the page learns its host
 * (an error before then goes to the console alone); `null` in the store tests' teardown, so no test's log outlives it.
 */
export const errorsTo = (log: HeldLog | null): void => void (held = log);

/**
 * [UI-73] [UI-113] An error: the raw error to the console (ADR 052), and where a log is kept a line, "Error: <where>
 * (<its type and code>)", through the repeat rule (ADR 243 decisions 2, 3). `where` is the code's own words: a
 * command's id, a job's name, a step.
 */
export function reportError<N extends string>(where: JobName<N>, error: unknown): void {
  logRaw(where, error);
  const kind = failureKind(error);
  held?.write(`error ${where} ${kind}`, { step: 'error', detail: errorDetail<N>(where, kind) });
}

/** A reporter of errors, for a module given one (`reportError` itself, a test's spy). */
export type ReportError = typeof reportError;

/** [UI-113] A write to the diagnostic log that failed: the console alone, as the log can't hold its own failure. */
export const reportLogFailure = (error: unknown): void => logRaw('the diagnostic log', error);

/**
 * The console alone: a failure whose caller writes a line of its own for it (a wake's `failed`, the stuck check's probe;
 * ADR 243 decision 3: never two), and the dev build's jobs over their ceilings (no error, ADR 186).
 */
export const consoleOnly = (...parts: unknown[]): void => logRaw(...parts);

/**
 * [CMD-53] The messages of an erase, in this window or another: this window let go of its database for it, so a storage
 * fault after one is that letting go's, and never replaces it or its *Reload* (D65).
 */
const AFTER_LETTING_GO: Record<FatalProblem, boolean> = {
  'cannot-open': false,
  'needs-newer-version': false,
  'other-version-open': false,
  'held-elsewhere': false,
  'erasing-elsewhere': true,
  'erase-failed': true,
  'erase-unfinished': true,
};

/**
 * [UI-73] The window's message after `fatal` (the start's failure, an erase's end, a storage fault): the one place that
 * decides which message wins (R-255). An erase's stays, unless the new one is also an erase's (D65).
 */
export const withFatal = (p: Problems, fatal: NonNullable<Problems['fatal']>): Problems =>
  p.fatal && AFTER_LETTING_GO[p.fatal.kind] && !AFTER_LETTING_GO[fatal.kind] ? p : { ...p, fatal };

/** The problems after a storage fault, or after Evolu cleared its error (`null`). */
export function afterFault(p: Problems, fault: StorageFault | null): Problems {
  if (fault === null) return p.fatal?.kind === 'other-version-open' ? { ...p, fatal: null } : p; // the wait is over
  switch (fault.kind) {
    case 'needs-newer-version':
    case 'other-version-open':
    case 'held-elsewhere':
      return withFatal(p, { kind: fault.kind });
    case 'runtime':
      return { ...p, banner: true };
  }
}

/**
 * What a failed command or job says, for a toast or a form's field: a `CoreError`'s own words (no error: the person is
 * told), or "Couldn't finish “<title>”" with the error reported by `where` (`reportError`): the one place a failed
 * command and a failed job both reach, so neither writes two lines (ADR 243 decision 3).
 */
export function problemText<N extends string>(error: unknown, where: JobName<N>, title: string): string {
  if (error instanceof CoreError) return error.message;
  reportError(where, error);
  return couldNotFinish(title);
}

/** What a failed command or job says, by its command's id or the job's name ("Show the list"). */
export type ProblemOf = <N extends string>(error: unknown, id: JobName<N>) => string;
/** Shows what work that failed outside a job says (the editor's preview, a key's or a drop's follow-up, R-121). */
export type ShowProblem = <N extends string>(error: unknown, id: JobName<N>) => void;

/** The store's text for a failed command or job: the line by its id or name, the text by its title as shown. */
export function problemReporter(o: { titleOf: (id: string) => string; show: (text: string) => void }) {
  const problemOf: ProblemOf = (error, id) => problemText(error, id, o.titleOf(id));
  const showProblem: ShowProblem = (error, id) => o.show(problemOf(error, id));
  return { problemOf, showProblem };
}
