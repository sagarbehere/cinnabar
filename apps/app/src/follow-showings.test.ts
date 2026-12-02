// [UI-113] ADR 243 decision 5: on the Mac (a log, no trace), a showing after a hide the stuck check doesn't measure.
import type { LogDetail, WakeStep } from '@cinnabar/core';
import { describe, expect, it, vi } from 'vitest';
import { shortShowings } from './follow-showings';
import type { ProbedShowing } from './showing-probe';

/** One showing after `hiddenMs`, its probe answered after `answerMs` (or failing), the page hidden again first when `hiddenAgain`. */
async function shownAfter(
  hiddenMs: number | null,
  o: { answerMs?: number; fails?: boolean; hiddenAgain?: boolean; detailed?: boolean } = {},
) {
  let now = 1_000;
  const lines: { step: WakeStep; detail: LogDetail | undefined }[] = [];
  let hiddenAgainAt: number | null = null; // the showing's, as page-life tells it
  let listener: ((s: ProbedShowing) => void) | null = null;
  let settle: (v: number) => void = () => undefined;
  let refuse: (e: unknown) => void = () => undefined;
  shortShowings(
    (l) => void (listener = l),
    { log: async (step, detail) => void lines.push({ step, detail }) },
    { now: () => now, eventsSince: () => [{ name: 'transportOpen' }], detailed: () => o.detailed ?? false },
  );
  const answer = new Promise<number>((resolve, reject) => ((settle = resolve), (refuse = reject)));
  listener!({
    hiddenMs,
    shownAt: 1_000,
    probe: () => ({ sentAt: 1_000, answer }),
    hiddenAgainAt: () => hiddenAgainAt,
    hiddenAgain: new Promise<number>(() => undefined),
  });
  if (o.hiddenAgain) hiddenAgainAt = now;
  now += o.answerMs ?? 0;
  if (o.fails) refuse(new TypeError('gone'));
  else settle(now);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return lines.map((l) => l.detail);
}

describe('the Mac’s short showings (ADR 243 decision 5)', () => {
  it('[UI-113] a probe of a second or more is written in the stuck check’s words; a quick one is not', async () => {
    expect(await shownAfter(12_000, { answerMs: 1_400 })).toEqual([
      'Shown again after 12 s: the database answered after 1.4 s',
    ]);
    expect(await shownAfter(12_000, { answerMs: 300 })).toEqual([]);
  });

  it('[UI-113] a failed probe by its kind; Evolu’s events with Detailed timing on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await shownAfter(5_000, { fails: true })).toEqual([
      'Shown again after 5 s: the database’s probe failed: TypeError',
    ]);
    expect(await shownAfter(5_000, { answerMs: 2_000, detailed: true })).toEqual([
      'Shown again after 5 s: the database answered after 2.0 s; Evolu meanwhile: transportOpen',
    ]);
    vi.restoreAllMocks();
  });

  it('[UI-113] a hide the stuck check measures, a start’s first showing, or a page hidden again first: nothing', async () => {
    expect(await shownAfter(60_000, { answerMs: 5_000 })).toEqual([]);
    expect(await shownAfter(null, { answerMs: 5_000 })).toEqual([]);
    expect(await shownAfter(12_000, { answerMs: 5_000, hiddenAgain: true })).toEqual([]);
  });
});
