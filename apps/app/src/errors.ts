// [UI-73] Where an error is shown (ADR 052): the window only without a database, a banner for a
// storage error while running, and a toast or a field for a command's error.
import { CoreError, couldNotFinish, type FatalProblem } from '@cinnabar/core';
import type { StorageFault } from '@cinnabar/storage/adapter';

export interface Problems {
  /** No database to use: the window shows only this. */
  fatal: { kind: FatalProblem; reason?: string } | null;
  /** A storage error while running: the banner stays until the app restarts. */
  banner: boolean;
}

export const NO_PROBLEMS: Problems = { fatal: null, banner: false };

/** [UI-73] The raw error, for the console only (ADR 052): the one place product code writes to the console (`no-console`, ADR 134). */
export const logRaw = (...parts: unknown[]): void => console.error(...parts);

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

/** [UI-73] The reason a message gives for an error: its own words, which the window shows under the message. */
export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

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
 * What a failed command says, for a toast or a form's field: a `CoreError`'s own words, or
 * "Couldn't finish “…”" with the raw error sent to `log` (the console).
 */
export function problemText(error: unknown, command: string, log: (error: unknown) => void): string {
  if (error instanceof CoreError) return error.message;
  log(error);
  return couldNotFinish(command);
}

/** The store's text for a failed command or job, by the command's id or a phrase ("Show the list"). */
export function problemReporter(o: {
  titleOf: (id: string) => string;
  log: (error: unknown) => void;
  show: (text: string) => void;
}) {
  const problemOf = (error: unknown, id: string) => problemText(error, o.titleOf(id), o.log);
  /** Work that failed outside a job (the editor's preview, a key's or a drop's follow-up), shown (R-121). */
  const showProblem = (error: unknown, id: string) => o.show(problemOf(error, id));
  return { problemOf, showProblem };
}
