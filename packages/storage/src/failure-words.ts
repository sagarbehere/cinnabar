// [UI-73] [UI-113] A failure in words, the one rule for every reason the app shows or logs: the window's under its message,
// the diagnostics' lines (a wake that failed, a trace's part). In storage, the lowest layer both the app and storage's own
// workers import (core may not be imported by a worker's code here). No Evolu, no DOM: a worker imports it.

/** How deep a failure's causes are followed: an error, the typed error it carries, and what that one carries. */
export const CAUSE_DEPTH = 3;

const CAUSE_ARROW = ' ← ';

/** An error's words, an `Error` or a plain object of its fields: its message, its name first unless plain. */
function errorWords(name: unknown, message: string): string {
  const named = typeof name === 'string' && name !== '' ? name : 'Error';
  if (message === '') return named;
  return named === 'Error' ? message : `${named}: ${message}`;
}

/**
 * One link's words: an error by `errorWords`, a result's error by its type, an error turned into a plain object (as
 * Evolu's `UnknownError` holds one, so it can be posted between workers) as an error, anything else as text.
 */
function ownWords(e: unknown): string {
  if (e instanceof Error) return errorWords(e.name, e.message);
  if (typeof e === 'object' && e !== null) {
    if ('type' in e) return String(e.type);
    if ('message' in e && typeof e.message === 'string') return errorWords('name' in e ? e.name : undefined, e.message);
  }
  return String(e);
}

/** What a link carries as its cause: its `cause`, or the error a result error wraps (Evolu's `UnknownError`'s `error`). */
function causeOf(e: unknown): unknown {
  if (typeof e !== 'object' || e === null) return undefined;
  if ('cause' in e && e.cause !== undefined) return e.cause;
  return 'type' in e && 'error' in e ? e.error : undefined;
}

/**
 * A failure and what caused it, in words: "SqliteWasmCompileError ← RangeError: Out of memory". Each cause it carries
 * follows after an arrow, `CAUSE_DEPTH` links at most.
 */
export function failureWords(e: unknown): string {
  const links = [ownWords(e)];
  for (let at = causeOf(e); at !== undefined && links.length < CAUSE_DEPTH; at = causeOf(at)) links.push(ownWords(at));
  return links.join(CAUSE_ARROW);
}
