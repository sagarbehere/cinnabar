// [UI-124] [CMD-64] [AGENT-49] ADR 250 decision 18: a task's address, written and read in one place, and what opening
// one does. `cinnabar://task/<id>` in the Mac and iOS apps (a registered scheme), `<web app>/task/<id>` in the web app;
// both open the task as quick find does (ADR 239, `link-outcome.ts`). Core doesn't own the ids' form (storage's adapter
// does), so an address reads as any one path segment, and one naming no task here says so when opened.

/** [UI-124] The scheme the Mac and iOS apps register, which a task's app address starts with. */
export const TASK_SCHEME = 'cinnabar';

/** [UI-124] The path's first segment, before the task's id, in both forms. */
export const TASK_PATH = 'task';

/** [UI-124] The longest id an address is read with: far longer than any id made, so a long URL is never taken for one. */
const MAX_ID_LENGTH = 64;

/** An address up to its id: the app's scheme, or the web app's origin; then the path's first segment. */
const addressStart = (origin?: string): string =>
  `${origin === undefined ? `${TASK_SCHEME}://` : `${origin}/`}${TASK_PATH}/`;

/**
 * [UI-124] A task's address: the app's (`cinnabar://task/<id>`), or with `origin` (`https://name`, no trailing slash)
 * the web app's there (`<origin>/task/<id>`); the id percent-encoded, so any id reads back whole (`addressedTask`).
 */
export const taskAddress = (id: string, origin?: string): string => `${addressStart(origin)}${encodeURIComponent(id)}`;

/** [AGENT-49] A task's address with `<id>` in the id's place, as a sentence shows its form: `<origin>/task/<id>`. */
export const taskAddressPattern = (origin?: string): string => `${addressStart(origin)}<id>`;

/** [UI-124] [SYNC-22] The web app's paths a task's address takes, as a host's rules write them (`/task/*`). */
export const TASK_PATHS = `/${TASK_PATH}/*`;

/** [UI-124] An address's two forms: the app's scheme, or a web origin; then `task/<id>`, a trailing slash allowed. */
const ADDRESS = new RegExp(`^(?:${TASK_SCHEME}://|https?://[^/?#]+/)${TASK_PATH}/([^/?#]+)/?(?:[?#].*)?$`, 'i');

/**
 * [UI-124] The task an address names, or null when it isn't a task's address (another path, no id, more segments, an id
 * that doesn't decode or is longer than `MAX_ID_LENGTH`): the scheme and `task` read in any case, a query or fragment
 * ignored. Only the id is taken from it (a link only selects, ADR 250 decision 18).
 */
export function addressedTask(url: string): string | null {
  const segment = ADDRESS.exec(url.trim())?.[1];
  if (segment === undefined) return null;
  const id = decodedSegment(segment);
  return id !== null && id.length > 0 && id.length <= MAX_ID_LENGTH ? id : null;
}

/** A path segment percent-decoded, or null when it doesn't decode (a lone `%`, bytes that aren't UTF-8). */
function decodedSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch (error) {
    if (error instanceof URIError) return null; // a malformed address names no task
    throw error;
  }
}
