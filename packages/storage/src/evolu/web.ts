// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createConsole, createNativeConsoleOutput } from '@evolu/common';
import { createEvoluDeps, createRun } from '@evolu/web';
import { eventRing, ringOutput, type EvoluEvent } from './events';
import type { CollectedTrace } from '../adapter';
import { requestTrace, TRACE_CHANNEL, TRACE_CONTEXTS, TRACE_KEYS, TRACE_WORKERS } from './request-trace';
import { deleteDatabaseFiles, type DeleteDatabaseDeps, type DeleteRefusal } from './delete';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';

export { isRecoveryPhrase } from './open';
export type { DeleteRefusal } from './delete';
export { hasDatabaseFiles } from './delete';
export type { OpenedEvolu } from './open';

/**
 * [UI-40] Evolu never asks the browser to keep the data (since `@evolu/web` 3.4 it asks after the first change, which
 * Firefox puts to the person with no context): the app asks when sync starts, and from Settings → Data (ADR 148).
 */
const neverAsk = () => undefined;

let windowDeps: ReturnType<typeof createEvoluDeps> | null = null;

/** [UI-113] ADR 223's second amendment: Evolu's events, kept once `keepEvoluEvents` was called before the first open. */
const events = eventRing();
let keepingEvents = false;

/** [UI-113] Keeps what Evolu does from now on (its debug log, `events.ts`); called before the window opens its first database. */
export const keepEvoluEvents = (): void => {
  keepingEvents = true;
};

/** [UI-113] What Evolu did at or after an instant (milliseconds since the epoch), oldest first; none unless kept. */
export const evoluEventsSince = (at: number): EvoluEvent[] => events.since(at);

/** [UI-113] ADR 232 decision 6: the folders ADR 224's test workers kept filler bytes in, on a phone that ran them. */
export const TRACE_DIRECTORIES = ['cinnabar-trace-sqlite', 'cinnabar-trace-files'] as const;

/**
 * [UI-113] ADR 232 decision 6: deletes those folders from this origin's private file system, each whole; a folder that
 * isn't there is fine (the next start finds none), any other failure is the caller's to report.
 */
export async function removeTraceDirectories(): Promise<void> {
  const root = await navigator.storage.getDirectory();
  for (const name of TRACE_DIRECTORIES)
    await root.removeEntry(name, { recursive: true }).catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
    });
}

/**
 * [UI-113] ADR 224's amendment: the measure's entries, gathered only when a slow line is written: the page's own ring read
 * here, each Evolu worker's asked for on the channel and taken as it answers, for at most `waitMs`.
 */
export async function collectTrace(waitMs: number): Promise<CollectedTrace> {
  const trace = requestTrace(); // every context's ring whole
  const ring = (globalThis as Record<symbol, unknown>)[Symbol.for(TRACE_KEYS.ring)];
  if (!Array.isArray(ring)) return { between: trace.between, missing: [TRACE_CONTEXTS.page] };
  const take = (entries: unknown) => {
    for (const e of Array.isArray(entries) ? (entries as { name?: unknown; detail?: unknown }[]) : [])
      if (typeof e?.name === 'string') trace.add(e.name, e.detail);
  };
  take(ring);
  const id = crypto.randomUUID(); // a collection's own: another's answers, or another window's, aren't taken
  const answered = new Set<string>();
  const channel = new BroadcastChannel(TRACE_CHANNEL);
  try {
    await new Promise<void>((done) => {
      const timer = setTimeout(done, waitMs);
      channel.onmessage = (m: MessageEvent<{ answer?: unknown; context?: unknown; entries?: unknown } | null>) => {
        if (m.data?.answer !== id || typeof m.data.context !== 'string') return;
        answered.add(m.data.context);
        take(m.data.entries);
        if (TRACE_WORKERS.every((w) => answered.has(w))) {
          clearTimeout(timer);
          done();
        }
      };
      channel.postMessage({ collect: id });
    });
  } finally {
    channel.close();
  }
  return { between: trace.between, missing: TRACE_WORKERS.filter((w) => !answered.has(w)) };
}

const windowConsole = () =>
  createConsole({
    level: 'debug',
    // arch-exception(clock-now): storage has no clock of its own to take; the events are stamped by the wall clock the database worker's `ping` answers in
    output: ringOutput(events, createNativeConsoleOutput(), () => Date.now()),
  });

/**
 * [SYNC-17] Opens a database through this window's one set of Evolu deps, made at the first open and never disposed, as
 * Evolu asks (`createEvoluDeps`: once per platform, disposed only at shutdown): every database the window opens (its
 * account, one being joined, the new one an erase makes) is a tenant of the same SharedWorker. In a native app that
 * worker is Evolu's one-tab fallback, whose lock only one set of deps holds; a second set never started (B-74).
 */
export const openEvoluWeb = (o: OpenEvoluOptions & { oneWindow: boolean }): Promise<OpenedEvolu> =>
  openEvolu(
    createRun(
      (windowDeps ??= createEvoluDeps({
        requestPersistentStorage: neverAsk,
        ...(keepingEvents ? { console: windowConsole() } : {}),
      })),
    ),
    o,
  );

/** ADR 176 decision 4: deletes closed database `name`'s files from this browser's (or webview's) storage, all or nothing (`deleteDatabaseFiles`). */
export const deleteDatabaseWeb = (
  name: string,
  o: Omit<DeleteDatabaseDeps, 'locks' | 'root'>,
): Promise<DeleteRefusal | null> =>
  deleteDatabaseFiles(name, { locks: navigator.locks, root: () => navigator.storage.getDirectory(), ...o });
