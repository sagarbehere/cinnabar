import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { TOAST_MS, TOAST_PHONE_MS } from './timing';
import { createToasts, type ToastState } from './toast';

function setup(phone = false) {
  const timers = fakeTimers();
  const seen: (ToastState | null)[] = [];
  const history = { version: 0 };
  const toasts = createToasts({
    timers,
    version: () => history.version,
    phone: () => phone,
    changed: (t) => seen.push(t),
  });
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

  it('[UI-72] on the phone a toast stays TOAST_PHONE_MS, and that long again once a hold has ended (the owner, 2026-10-31; ADR 192)', () => {
    const { timers, toasts } = setup(true);
    toasts.show('Exported all data');
    timers.advance(TOAST_PHONE_MS - 1);
    expect(toasts.current).toEqual({ message: 'Exported all data' });
    timers.advance(1);
    expect(toasts.current).toBeNull();
    toasts.show('Completed “Buy milk”');
    toasts.hold('pointer', true); // a finger on it
    timers.advance(TOAST_MS * 10);
    toasts.hold('pointer', false);
    timers.advance(TOAST_PHONE_MS - 1);
    expect(toasts.current).not.toBeNull();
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
    expect(toasts.current).toEqual({ message: 'Completed “Plan trip”', undoVersion: 4 });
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
