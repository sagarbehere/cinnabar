// The page's reloads, owned here: nothing else calls `location.reload` (signature `location-reload-outside-owner`). A
// reload loses a write the database hasn't confirmed (Evolu keeps one only in its coordinator's memory, ADR 233), so
// the reload the person asks for to update ([UI-81]) waits for those first, for at most `RELOAD_WRITES_WAIT_MS`. The
// others decide for themselves: the stuck check reloads only when nothing waits (ADR 233), and a join or an erase
// reloads onto another account, where what waited was the old one's; a start that failed while hidden had stored nothing.
import { readReloadMark, reloadMark, type ReloadReason } from '@cinnabar/core';
import { RELOAD_WRITES_POLL_MS, RELOAD_WRITES_WAIT_MS, timerNow, windowWait } from '@cinnabar/ui/logic';
import { consoleOnly, reportLogFailure } from './errors';
import type { PageLife } from './page-life';
import type { AppUpdates } from './service-worker';

/** Where a reload's reason waits for the next start: the page's session storage, which a reload keeps. */
const RELOAD_MARK_KEY = 'cinnabar:reloaded';

/**
 * Reloads the page, for `why` (core's `ReloadReason`, each caller's own: `update`, the new version's hand-over, once
 * `afterWrites` has waited for this window's writes; `stuck-checked`, ADR 233's, which counted what would be lost and
 * found nothing; `erase`, `join` and `followed-other-window`, onto another account, where what waited was the old one's;
 * `person-reload`, a message's *Reload*, shown only with no database to write; `start-again`, a start that failed
 * while hidden before its store was made, so nothing was written). A reload for any other reason needs a reason there
 * first, and its own answer to what it would lose. [UI-113] ADR 243 decision 9: the reason is kept first, synchronously
 * (a reload never waits for a write: ADR 233), for the next start's line.
 */
export function reloadPage(why: ReloadReason, storage: Pick<Storage, 'setItem'> | null = pageSession()): void {
  try {
    storage?.setItem(RELOAD_MARK_KEY, reloadMark(why, timerNow()));
  } catch (error) {
    reportLogFailure(error); // a storage that refuses (a private window's): the reload goes on, its line lost
  }
  location.reload();
}

/** [UI-113] ADR 243 decision 9: the reason the page last reloaded itself, read once and cleared; null after a launch. */
export function takeReloadMark(
  storage: Pick<Storage, 'getItem' | 'removeItem'> | null = pageSession(),
): ReloadReason | null {
  try {
    const text = storage?.getItem(RELOAD_MARK_KEY) ?? null;
    storage?.removeItem(RELOAD_MARK_KEY);
    return readReloadMark(text, timerNow());
  } catch (error) {
    reportLogFailure(error);
    return null;
  }
}

/** The page's session storage, or none where reading it throws (a sandboxed frame): the one way to it. */
export function pageSession(): Storage | null {
  try {
    return sessionStorage;
  } catch (error) {
    reportLogFailure(error);
    return null;
  }
}

export interface WrittenDeps {
  /** The writes the database hasn't confirmed (storage's `unconfirmedWrites`). */
  unconfirmedWrites: () => number;
  wait: (ms: number) => Promise<void>;
  /** Says how many writes a reload past the wait leaves unconfirmed. */
  log: (waiting: number) => void;
}

/**
 * [UI-81] Resolves once no write waits to be confirmed, or after `RELOAD_WRITES_WAIT_MS` of waits, saying how many still
 * wait. Counted by the waits themselves, not a clock, so a clock set back or stopped can't make it wait longer.
 */
async function whenWritten(d: WrittenDeps): Promise<void> {
  for (let waited = 0; d.unconfirmedWrites() > 0; waited += RELOAD_WRITES_POLL_MS) {
    if (waited >= RELOAD_WRITES_WAIT_MS) return d.log(d.unconfirmedWrites());
    await d.wait(RELOAD_WRITES_POLL_MS);
  }
}

/** The page's waits and console, for `afterWrites`. */
const PAGE_WAITS: Pick<WrittenDeps, 'wait' | 'log'> = {
  wait: windowWait,
  log: (waiting) => consoleOnly(`reloading to update with ${waiting} write(s) not yet confirmed`),
};

/** [UI-81] The new versions' reports, their *Reload to update* (`apply`) waiting for this window's writes first. */
export function afterWrites(
  updates: AppUpdates | null,
  opened: { unconfirmedWrites: () => number },
  page: Pick<WrittenDeps, 'wait' | 'log'> = PAGE_WAITS,
): AppUpdates | null {
  if (!updates) return null;
  return {
    ...updates,
    apply: async () => {
      await whenWritten({ unconfirmedWrites: opened.unconfirmedWrites, ...page });
      await updates.apply();
    },
  };
}

/** [UI-73] What a failed start knew: whether the page is shown now, and whether its store was made before it failed. */
export interface FailedStart {
  life: Pick<PageLife, 'shown' | 'onShown'>;
  /** A store made could have taken a write the database hasn't confirmed (a wake's), which a reload would lose. */
  storeMade: boolean;
}

/**
 * [UI-73] A start that failed: shown at once (`show`) when the page is shown, the message being what the person sees,
 * or when its store was made (a reload could lose its writes). One that failed while hidden before any store (the
 * phone started the app in the background, for a wake or a reminder's press on a locked phone) is tried again by a
 * reload when the page is next shown, which starts shown, so a second failure shows the message.
 */
export function afterFailedStart(start: FailedStart, show: () => void, reload: (why: ReloadReason) => void): void {
  if (start.life.shown() || start.storeMade) return show();
  start.life.onShown(() => reload('start-again'));
}
