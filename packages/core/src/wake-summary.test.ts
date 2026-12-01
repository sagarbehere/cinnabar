import { describe, expect, it } from 'vitest';
import { WAKE_STEPS, type WakeEntry } from './wake-log';
import { diagnosticLines, SUMMARY_STEPS, wakeOutcomeLine, wakeOutcomes, wakeSummaryLines } from './wake-summary';

const s = 1_000;
const at = (n: number) => `t${n}`;

/** A wake as the shell and the page write it: woken at `t`, its steps at their times after it. */
function wake(t: number, kind: string, steps: [number, WakeEntry['step'], string?][]): WakeEntry[] {
  return [
    { at: t, step: 'woken', detail: `${kind};unlimited` },
    ...steps.map(([after, step, detail]) => ({ at: t + after, step, ...(detail === undefined ? {} : { detail }) })),
  ];
}

/** The 08:26 wake of build 2217's log: already loaded, up to date after 0.7 s, planned, done. */
const quick = (t: number) =>
  wake(t, 'refresh', [
    [0, 'heard', '600.0'],
    [500, 'sync', '0.5\tstill syncing'],
    [700, 'synced', '0.7'],
    [1_000, 'planned'],
    [1_100, 'done'],
  ]);

/** 2026-11-24 12:06's: loaded first, the page stopped at 0.9 s, iOS ended it at 25.6 s. */
const frozen = (t: number) =>
  wake(t, 'processing', [
    [3_400, 'heard', '2.0'],
    [25_600, 'expired', '25.6'],
    [25_600, 'paused', '0.9'],
  ]);

describe('background wakes measured as a whole (ADR 232 decision 3)', () => {
  it('[UI-113] a wake’s line says how it went in the time iOS gave: up to date, planned, done', () => {
    const [w] = wakeOutcomes(quick(10 * s));
    expect(wakeOutcomeLine(w!)).toBe(
      'Wake (refresh; the app already loaded): up to date after 0.7 s, reminders planned, done at 1.1 s',
    );
  });

  it('[UI-113] a wake iOS ended: not up to date, when it ended, and when the page last ran', () => {
    const [w] = wakeOutcomes(frozen(10 * s));
    expect(wakeOutcomeLine(w!)).toBe(
      'Wake (processing; the app loaded first): not up to date when it ended, iOS ended it at 25.6 s; the page last ran at 0.9 s',
    );
  });

  it('[UI-113] a wake out of its 20 s plans without being up to date; one the app ended; a page that never ran', () => {
    const budget = wake(0, 'refresh', [
      [0, 'heard', '900.0'],
      [20_000, 'unsynced', 'still syncing'],
      [20_200, 'planned'],
      [20_300, 'done'],
    ]);
    const ended = wake(100 * s, 'refresh', [
      [27_000, 'ended'],
      [27_000, 'paused', ''],
    ]);
    expect(wakeOutcomes([...budget, ...ended]).map(wakeOutcomeLine)).toEqual([
      'Wake (refresh; the app already loaded): not up to date at 20 s (still syncing), reminders planned, done at 20.3 s',
      'Wake (refresh): not up to date when it ended, ended by the app at 27.0 s; the page didn’t run',
    ]);
  });

  it('[UI-113] two wakes together are one, with both kinds, as the shell writes them: the second only `joined`', () => {
    const together = wake(0, 'refresh', [
      [0, 'heard', '900.0'],
      [300, 'joined', 'processing;unlimited'],
      [700, 'synced', '0.7'],
      [900, 'planned'],
      [1_000, 'done'],
    ]);
    const outcomes = wakeOutcomes(together);
    expect([outcomes.length, outcomes[0]!.kinds, outcomes[0]!.end]).toEqual([
      1,
      ['refresh', 'processing'],
      { by: 'done', ms: 1_000 },
    ]);
    expect(wakeOutcomeLine(outcomes[0]!)).toMatch(
      /^Wake \(refresh and processing; the app already loaded\): up to date/,
    );
  });

  it('[UI-113] a wake’s lines end with it: a later failure of the shell’s (asking iOS) isn’t the wake’s', () => {
    const entries: WakeEntry[] = [
      ...quick(0),
      { at: 3_600 * s, step: 'failed', detail: 'BGTaskSchedulerErrorDomain 1' },
    ];
    const [w] = wakeOutcomes(entries);
    expect([w!.failed, w!.last]).toEqual([null, quick(0).length - 1]);
  });

  it('[UI-113] the wakes not up to date, by how they ended: failed, ended unplanned, planned without it', () => {
    const failed = wake(0, 'refresh', [
      [0, 'heard', '900.0'],
      [500, 'failed', 'SqliteWasmCompileError'],
      [600, 'done'],
    ]);
    expect(wakeSummaryLines(failed, at)).toEqual([
      'Background wakes on builds before these lines (since t0): 1. Not up to date: 1 (failed 1).',
    ]);
  });

  it('[UI-113] the summary: per build, newest first, the wakes up to date with their median and slowest, the rest by how they ended', () => {
    const entries: WakeEntry[] = [
      ...quick(0),
      { at: 50 * s, step: 'started', detail: '2240' },
      ...quick(100 * s),
      ...frozen(200 * s),
      ...wake(300 * s, 'refresh', [
        [0, 'heard', '900.0'],
        [3_000, 'synced', '3.0'],
        [3_200, 'planned'],
        [3_300, 'done'],
      ]),
      ...wake(400 * s, 'refresh', [
        [0, 'heard', '900.0'],
        [1_000, 'synced', '1.0'],
        [1_200, 'planned'],
        [1_300, 'done'],
      ]),
    ];
    expect(wakeSummaryLines(entries, at)).toEqual([
      'Background wakes on build 2240 (since t100000): 4. Up to date: 3 (median 1.0 s, slowest 3.0 s). Not up to date: 1 (iOS ended 1; the page stopped in 1). The app loaded first: 1, up to date in 0.',
      'Background wakes on builds before these lines (since t0): 1. Up to date: 1 (median 0.7 s, slowest 0.7 s).',
    ]);
    expect(wakeSummaryLines([], at)).toEqual([]);
  });

  it('[UI-113] the log as shown: each ended wake’s line after its last, at its time; another job’s line between stays the job’s', () => {
    const entries: WakeEntry[] = [
      ...quick(0).slice(0, 4),
      { at: 800, step: 'busy', detail: '1.2 s: Plan' },
      ...quick(0).slice(4),
    ];
    const lines = diagnosticLines(entries, at);
    expect(lines.slice(-3)).toEqual([
      't1000 · Reminders planned',
      't1100 · Told iOS the wake is done',
      't1100 · Wake (refresh; the app already loaded): up to date after 0.7 s, reminders planned, done at 1.1 s',
    ]);
    expect(lines).toContain('t800 · Busy 1.2 s: Plan');
  });

  it('[UI-113] ADR 243: every line of a step the summary doesn’t read, inside a wake, changes nothing of it', () => {
    const plain = [...quick(0), ...frozen(100 * s)];
    const others = WAKE_STEPS.filter((step) => !SUMMARY_STEPS.has(step));
    expect(others).toEqual(expect.arrayContaining(['error', 'repaired', 'connection', 'startTimes', 'account']));
    const among = (entries: WakeEntry[]) =>
      entries.flatMap((e): WakeEntry[] => [e, ...others.map((step) => ({ at: e.at, step, detail: 'x' }))]);
    expect(wakeSummaryLines(among(plain), at)).toEqual(wakeSummaryLines(plain, at));
    const without = (entries: WakeEntry[]) => wakeOutcomes(entries).map(({ last: _, ...w }) => w); // `last` is an index
    expect(without(among(plain))).toEqual(without(plain));
  });
});
