// [UI-81] The update's reload waits for this window's writes to be stored first, for a bounded time.
import { RELOAD_WRITES_WAIT_MS } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import { whenWritten } from './reload';

/** A clock the waits move; `confirmedAt`: when the last write is confirmed (null: never). */
async function waitFor(confirmedAt: number | null) {
  let now = 0;
  const logged: number[] = [];
  await whenWritten({
    unconfirmedWrites: () => (confirmedAt !== null && now >= confirmedAt ? 0 : 2),
    now: () => now,
    wait: async (ms) => void (now += ms),
    log: (waiting) => void logged.push(waiting),
  });
  return { at: now, logged };
}

describe('the update’s reload, after this window’s writes ([UI-81])', () => {
  it('[UI-81] waits until the writes are confirmed, and no longer; past the limit it goes on and says how many still wait', async () => {
    expect(await waitFor(0)).toEqual({ at: 0, logged: [] }); // nothing waiting: at once
    const soon = await waitFor(400);
    expect([soon.at >= 400 && soon.at < 500, soon.logged]).toEqual([true, []]);
    expect(await waitFor(null)).toEqual({ at: RELOAD_WRITES_WAIT_MS, logged: [2] });
  });
});
