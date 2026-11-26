// The page's reloads, owned here: nothing else calls `location.reload` (signature `location-reload-outside-owner`). A
// reload loses a write the database hasn't confirmed (Evolu keeps one only in its coordinator's memory, ADR 233), so
// the reload the person asks for to update ([UI-81]) waits for those first, for at most `RELOAD_WRITES_WAIT_MS`. The
// others decide for themselves: the stuck check reloads only when nothing waits (ADR 233), and a join or an erase
// reloads onto another account, where what waited was the old one's; a start that failed while hidden had stored nothing.
import { RELOAD_WRITES_POLL_MS, RELOAD_WRITES_WAIT_MS } from '@cinnabar/ui/logic';
import { logRaw } from './errors';
import type { PageLife } from './page-life';
import type { AppUpdates } from './service-worker';

/**
 * Why the page reloads, which each caller says: `update`, the new version's hand-over, once `afterWrites` has waited
 * for this window's writes; `stuck-checked`, ADR 233's reload, which counted what would be lost and found nothing;
 * `account-changed`, a join or an erase, onto another account, where what waited was the old one's; `start-again`, a
 * start that failed while the page was hidden and before its store was made (`afterFailedStart`), so nothing was written. A reload for any
 * other reason needs a reason here first, and its own answer to what it would lose.
 */
export type ReloadReason = 'update' | 'stuck-checked' | 'account-changed' | 'start-again';

/** Reloads the page, for `_why`: the caller's statement, read by the type and a reader, not at run time. */
export const reloadPage = (_why: ReloadReason): void => location.reload();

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
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: (waiting) => logRaw(`reloading to update with ${waiting} write(s) not yet confirmed`),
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
export function afterFailedStart(start: FailedStart, show: () => void, reload: (why: 'start-again') => void): void {
  if (start.life.shown() || start.storeMade) return show();
  start.life.onShown(() => reload('start-again'));
}
