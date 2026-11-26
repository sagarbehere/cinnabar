// The page's reloads, owned here: nothing else calls `location.reload` (signature `location-reload-outside-owner`). A
// reload loses a write the database hasn't confirmed (Evolu keeps one only in its coordinator's memory, ADR 233), so
// the reload the person asks for to update ([UI-81]) waits for those first, for at most `RELOAD_WRITES_WAIT_MS`. The
// others decide for themselves: the stuck check reloads only when nothing waits (ADR 233), and a join or an erase
// reloads onto another account, where what waited was the old one's.
import { RELOAD_WRITES_POLL_MS, RELOAD_WRITES_WAIT_MS, timerNow } from '@cinnabar/ui/logic';
import { logRaw } from './errors';
import type { AppUpdates } from './service-worker';

/** Reloads the page. */
export const reloadPage = (): void => location.reload();

export interface WrittenDeps {
  /** The writes the database hasn't confirmed (storage's `unconfirmedWrites`). */
  unconfirmedWrites: () => number;
  now: () => number;
  wait: (ms: number) => Promise<void>;
  /** Says how many writes a reload past the wait leaves unconfirmed. */
  log: (waiting: number) => void;
}

/** [UI-81] Resolves once no write waits to be confirmed, or after `RELOAD_WRITES_WAIT_MS`, saying how many still wait. */
export async function whenWritten(d: WrittenDeps): Promise<void> {
  const until = d.now() + RELOAD_WRITES_WAIT_MS;
  while (d.unconfirmedWrites() > 0) {
    if (d.now() >= until) return d.log(d.unconfirmedWrites());
    await d.wait(RELOAD_WRITES_POLL_MS);
  }
}

/** [UI-81] The new versions' reports, their *Reload to update* waiting for this window's writes first. */
export function afterWrites(
  updates: AppUpdates | null,
  opened: { unconfirmedWrites: () => number },
): AppUpdates | null {
  if (!updates) return null;
  return {
    ...updates,
    apply: async () => {
      await whenWritten({
        unconfirmedWrites: opened.unconfirmedWrites,
        now: timerNow,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        log: (waiting) => logRaw(`reloading to update with ${waiting} write(s) not yet confirmed`),
      });
      await updates.apply();
    },
  };
}
