// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createConsole, createNativeConsoleOutput } from '@evolu/common';
import { createEvoluDeps, createRun } from '@evolu/web';
import { eventRing, ringOutput, type EvoluEvent } from './events';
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
export const openEvoluWeb = (o: OpenEvoluOptions): Promise<OpenedEvolu> =>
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
