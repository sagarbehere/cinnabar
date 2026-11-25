import { describe, expect, it } from 'vitest';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { STUCK_HIDE_MS, stuckChecked, stuckDetail, stuckReloads } from './stuck-database';

describe('a database stuck after a long hide (ADR 233)', () => {
  it('[UI-113] ADR 233 decision 1: checked only after a hide of 60 s or more, never at a page’s first showing', () => {
    expect([
      stuckChecked({ shownBefore: true, hiddenMs: STUCK_HIDE_MS }),
      stuckChecked({ shownBefore: true, hiddenMs: STUCK_HIDE_MS - 1 }),
      stuckChecked({ shownBefore: true, hiddenMs: null }), // never hidden
      stuckChecked({ shownBefore: false, hiddenMs: 10 * STUCK_HIDE_MS }), // a launch for a wake, shown now for the first time
    ]).toEqual([true, false, false, false]);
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
