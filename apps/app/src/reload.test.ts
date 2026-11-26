// [UI-81] The update's reload waits for this window's writes to be stored first, for a bounded time.
import { RELOAD_WRITES_WAIT_MS } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import { afterWrites } from './reload';

/**
 * *Reload to update* through `afterWrites`, its waits moving a clock; `confirmedAt`: when the last write is confirmed
 * (null: never). Says when the hand-over (`apply`) ran, with how many writes waited then, and what was logged.
 */
async function reloadWith(confirmedAt: number | null) {
  let at = 0;
  const unconfirmedWrites = () => (confirmedAt !== null && at >= confirmedAt ? 0 : 2);
  const applied: { at: number; waiting: number }[] = [];
  const logged: number[] = [];
  const updates = afterWrites(
    { onWaiting: () => undefined, apply: async () => void applied.push({ at, waiting: unconfirmedWrites() }) },
    { unconfirmedWrites },
    { wait: async (ms) => void (at += ms), log: (waiting) => void logged.push(waiting) },
  );
  await updates!.apply();
  return { applied, logged };
}

describe('the update’s reload, after this window’s writes ([UI-81])', () => {
  it('[UI-81] hands over only once the writes are confirmed; past the limit it hands over anyway and says how many still wait', async () => {
    expect(await reloadWith(0)).toEqual({ applied: [{ at: 0, waiting: 0 }], logged: [] }); // nothing waiting: at once
    const soon = await reloadWith(400);
    expect([soon.applied.length, soon.applied[0]!.waiting, soon.applied[0]!.at < 500, soon.logged]).toEqual([
      1,
      0,
      true,
      [],
    ]);
    expect(await reloadWith(null)).toEqual({ applied: [{ at: RELOAD_WRITES_WAIT_MS, waiting: 2 }], logged: [2] });
    expect(afterWrites(null, { unconfirmedWrites: () => 0 })).toBeNull(); // a native app: no new versions to apply
  });
});
