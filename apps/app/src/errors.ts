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

/**
 * The store's two ways of saying a command or the list failed: `problemOf` gives the text (for a
 * toast or a form's field), `listProblem` toasts it for work outside a command (a refresh).
 */
export function problemReporter(o: { titleOf: (id: string) => string; toast: (message: string) => void; log: (error: unknown) => void }) {
  const problemOf = (error: unknown, id: string) => problemText(error, o.titleOf(id), o.log);
  return { problemOf, listProblem: (error: unknown) => o.toast(problemOf(error, 'Show the list')) };
}
