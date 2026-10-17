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

/** The problems after a storage fault, or after Evolu cleared its error (`null`). */
export function afterFault(p: Problems, fault: StorageFault | null): Problems {
  if (fault === null) return p.fatal?.kind === 'other-version-open' ? { ...p, fatal: null } : p; // the wait is over
  switch (fault.kind) {
    case 'needs-newer-version':
    case 'other-version-open':
      return { ...p, fatal: { kind: fault.kind } };
    case 'runtime':
      return { ...p, banner: true };
    case 'sync':
      return p; // the sync status shows these, from Phase 4 ([UI-03])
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
export function problemReporter(o: { titleOf: (id: string) => string; log: (error: unknown) => void; show: (text: string) => void }) {
  const problemOf = (error: unknown, id: string) => problemText(error, o.titleOf(id), o.log);
  /** Work that failed outside a job (the editor's preview, a key's or a drop's follow-up), shown (R-121). */
  const showProblem = (error: unknown, id: string) => o.show(problemOf(error, id));
  return { problemOf, showProblem };
}
