// Test support: timers a test advances by hand (`Timers` in timing.ts). Not exported from the package.

/** Fake timers: `advance(ms)` runs what is due. */
export function fakeTimers() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  return {
    set: (fn: () => void, ms: number) => (due.set(next, { at: now + ms, fn }), next++),
    clear: (h: unknown) => void due.delete(h as number),
    advance(ms: number) {
      now += ms;
      for (const [h, t] of [...due]) {
        if (t.at > now) continue;
        due.delete(h);
        t.fn();
      }
    },
  };
}
