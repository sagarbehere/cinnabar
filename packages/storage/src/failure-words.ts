// [UI-73] [UI-113] A failure in words, the one rule for every reason the app shows or logs: the window's under its message,
// the diagnostics' lines (a wake that failed, a trace's part). In storage, the lowest layer both the app and storage's own
// workers import (core may not be imported by a worker's code here). No Evolu, no DOM: a worker imports it.

/** How deep a failure's causes are followed: an error, the typed error it carries, and what that one carries. */
export const CAUSE_DEPTH = 3;

const CAUSE_ARROW = ' ← ';

/** One link's words: an error's message (its name first unless plain), a result's error by its type, else as text. */
function ownWords(e: unknown): string {
  if (e instanceof Error) {
    if (e.message === '') return e.name;
    return e.name === 'Error' ? e.message : `${e.name}: ${e.message}`;
  }
  if (typeof e === 'object' && e !== null && 'type' in e) return String(e.type);
  return String(e);
}

/**
 * A failure and what caused it, in words: "SqliteWasmCompileError ← RangeError: Out of memory". Each `cause` it carries
 * follows after an arrow, `CAUSE_DEPTH` links at most.
 */
export function failureWords(e: unknown): string {
  const links: string[] = [];
  let at: unknown = e;
  while (links.length < CAUSE_DEPTH) {
    links.push(ownWords(at));
    if (typeof at !== 'object' || at === null || !('cause' in at) || at.cause === undefined) break;
    at = at.cause;
  }
  return links.join(CAUSE_ARROW);
}
