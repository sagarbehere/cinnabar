import { describe, expect, it } from 'vitest';
import { TOAST_MS } from './timing';
import { createToasts, type ToastState } from './toast';

/** Fake timers: `advance(ms)` runs what is due. */
function fakeTimers() {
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

function setup() {
  const timers = fakeTimers();
  const seen: (ToastState | null)[] = [];
  const history = { version: 0 };
  const toasts = createToasts({ timers, version: () => history.version, changed: (t) => seen.push(t) });
  return { timers, toasts, seen, history };
}

describe('toasts (ADR 060)', () => {
  it('[UI-72] a toast stays 6 s, then goes', () => {
    const { timers, toasts } = setup();
    toasts.show('Exported all data');
    timers.advance(TOAST_MS - 1);
    expect(toasts.current).toEqual({ message: 'Exported all data' });
    timers.advance(1);
    expect(toasts.current).toBeNull();
  });

  it('[UI-72] it stays while the pointer is over it or focus is inside it, and 6 s more once both have left', () => {
    const { timers, toasts } = setup();
    toasts.show('Deleted “Plan trip”', 'Undo');
    timers.advance(5_000);
    toasts.hold('pointer', true);
    toasts.hold('focus', true);
    timers.advance(60_000);
    toasts.hold('pointer', false);
    timers.advance(60_000); // focus is still inside
    expect(toasts.current?.message).toBe('Deleted “Plan trip”');
    toasts.hold('focus', false);
    timers.advance(TOAST_MS - 1);
    expect(toasts.current).not.toBeNull(); // a fresh 6 s, not the second that was left
    timers.advance(1);
    expect(toasts.current).toBeNull();
  });

  it('[UI-72] a new toast replaces the current one, with its own 6 s', () => {
    const { timers, toasts } = setup();
    toasts.show('First');
    timers.advance(5_000);
    toasts.show('Second');
    timers.advance(5_000);
    expect(toasts.current).toEqual({ message: 'Second' });
    timers.advance(1_000);
    expect(toasts.current).toBeNull();
  });

  it('[UI-72] an Undo toast goes as soon as the undo history moves on; a toast without Undo stays', () => {
    const { toasts, history } = setup();
    history.version = 4;
    toasts.show('Completed “Plan trip”', 'Undo');
    toasts.historyMoved(); // the command that made it: same version
    expect(toasts.current).toEqual({ message: 'Completed “Plan trip”', action: 'Undo', undoVersion: 4 });
    history.version = 5; // ⌘Z
    toasts.historyMoved();
    expect(toasts.current).toBeNull();
    toasts.show('Already in Today');
    history.version = 9;
    toasts.historyMoved();
    expect(toasts.current).toEqual({ message: 'Already in Today' });
  });

  it('a toast that goes while held forgets the hold: the next one counts down', () => {
    const { timers, toasts } = setup();
    toasts.show('Moved', 'Undo');
    toasts.hold('pointer', true);
    toasts.dismiss(); // its Undo was clicked: the pill is gone, so no leave event will come
    toasts.show('Exported all data');
    timers.advance(TOAST_MS);
    expect(toasts.current).toBeNull();
  });

  it('tells its listener each change, once', () => {
    const { timers, toasts, seen } = setup();
    toasts.show('A');
    toasts.hold('pointer', true);
    toasts.hold('pointer', false);
    timers.advance(TOAST_MS);
    toasts.dismiss(); // nothing showing: no change
    expect(seen).toEqual([{ message: 'A' }, null]);
  });
});
