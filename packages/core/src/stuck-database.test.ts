import { describe, expect, it } from 'vitest';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { STUCK_HIDE_MS, stuckChecked, stuckDetail, stuckReloads, stuckWaiting } from './stuck-database';

describe('a database stuck after a long hide (ADR 233)', () => {
  it('[UI-113] ADR 233 decision 1: checked only after a hide of 60 s or more, never at a page’s first showing', () => {
    expect([
      stuckChecked(STUCK_HIDE_MS),
      stuckChecked(STUCK_HIDE_MS - 1),
      stuckChecked(null), // no hide behind it: a start, or a launch for a wake shown now for the first time
    ]).toEqual([true, false, false]);
  });

  it('[UI-113] ADR 233 decision 2: unanswered, it reloads only with no write waiting', () => {
    expect([stuckReloads(0), stuckReloads(1), stuckReloads(3)]).toEqual([true, false, false]);
  });

  it('[UI-113] ADR 233 decision 3: the line says how the showing went, each time', () => {
    const hidden = 351_200;
    expect([
      stuckDetail(hidden, { answeredMs: 600 }),
      stuckDetail(hidden, { reloaded: true }),
      stuckDetail(hidden, { waiting: 1, answeredMs: 23_100 }),
      stuckDetail(hidden, { waiting: 2, hiddenAgainMs: 30_200 }),
      stuckDetail(hidden, { failed: 'NotFoundError' as FailureKind }),
      stuckDetail(hidden, { calledOff: 1 }),
    ]).toEqual([
      'Shown again after 351 s: the database answered after 0.6 s',
      'Shown again after 351 s: the database didn’t answer in 1.5 s; reloading',
      'Shown again after 351 s: the database didn’t answer in 1.5 s; 1 write waiting, so not reloaded: it answered after 23.1 s',
      'Shown again after 351 s: the database didn’t answer in 1.5 s; 2 writes waiting, so not reloaded: it hadn’t answered when the page was hidden again after 30.2 s',
      'Shown again after 351 s: the database’s probe failed: NotFoundError',
      'Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading called off: 1 write waiting by then',
    ]);
  });
});

describe('what a reload at a stuck showing would lose (ADR 233 decision 2)', () => {
  const calm = {
    unconfirmed: 0,
    oldestQueued: null,
    mark: 100,
    lastInput: null,
    shownAt: 90,
    open: false,
    shown: true,
  };
  it('[UI-113] nothing: no write unconfirmed, no job queued before the showing, no input since it, nothing open, still shown', () => {
    expect(stuckWaiting(calm)).toBe(0);
    expect(stuckWaiting({ ...calm, oldestQueued: 100, lastInput: 89 })).toBe(0); // a job queued at the mark, input before the showing
  });
  it('[UI-113] counts each: the writes unconfirmed, a job queued before, input since, something open, the page hidden', () => {
    expect(stuckWaiting({ ...calm, unconfirmed: 2 })).toBe(2);
    expect(stuckWaiting({ ...calm, oldestQueued: 99 })).toBe(1);
    expect(stuckWaiting({ ...calm, lastInput: 90 })).toBe(1);
    expect(stuckWaiting({ ...calm, open: true })).toBe(1);
    expect(stuckWaiting({ ...calm, shown: false })).toBe(1);
    expect(
      stuckWaiting({
        unconfirmed: 1,
        oldestQueued: 1,
        mark: 100,
        lastInput: 95,
        shownAt: 90,
        open: true,
        shown: false,
      }),
    ).toBe(5);
  });
});
