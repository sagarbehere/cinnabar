import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import {
  wakeOverAt,
  wakeSynced,
  busyDetail,
  diagnosticsHeader,
  readDeviceFacts,
  planDetail,
  readWakeLog,
  shownDetail,
  syncAtBudget,
  syncSeconds,
  syncStepDetail,
  WAKE_END_MS,
  WAKE_LOG_LIMIT,
  wakeLines,
  type WakeEntry,
} from './wake-log';

/** An entry as the shell writes it (`background.rs`'s `append`): one JSON line. */
const shellLine = (entry: WakeEntry): string => JSON.stringify(entry);

const timeOf = (at: number) => `t${at}`;

const wakeLine = (entry: WakeEntry, timeOf: (at: number) => string) => wakeLines([entry], timeOf)[0];

describe('the wake log (ADR 208’s amendment)', () => {
  it('[UI-113] the page shown again: how long the database took, when its worker ran the probe, the page’s pause, and what Evolu did, each event once with its count', () => {
    const detail = shownDetail({
      answeredMs: 5_120,
      ranMs: 5_010,
      pausedMs: 30,
      events: ['transportClose', 'transportOpen', 'requestApplySyncMessage', 'requestApplySyncMessage'],
      evolu: true,
    });
    expect(wakeLine({ at: 1, step: 'shown', detail }, timeOf)).toBe(
      't1 · Shown again: the database answered after 5.1\u00a0s (run after 5.0\u00a0s; the page paused 0.0\u00a0s at most); Evolu meanwhile: transportClose, transportOpen, requestApplySyncMessage ×2',
    );
    expect(shownDetail({ answeredMs: 1_200, ranMs: 100, pausedMs: 1_100, events: [], evolu: true })).toContain(
      'Evolu logged nothing meanwhile',
    );
    // ADR 232 decision 5: with Evolu's events not kept, no clause about them
    expect(shownDetail({ answeredMs: 1_200, ranMs: 100, pausedMs: 0, events: [], evolu: false })).toBe(
      '1.2\u00a0s (run after 0.1\u00a0s; the page paused 0.0\u00a0s at most)',
    );
    expect(readWakeLog(shellLine({ at: 2, step: 'shown', detail }))).toEqual([{ at: 2, step: 'shown', detail }]); // the reader keeps it
  });

  it('[UI-113] reads back what was written, oldest first, a line that isn’t an entry passed over', () => {
    const written: WakeEntry[] = [
      { at: 1, step: 'asked' },
      { at: 2, step: 'synced', detail: '3.1' },
    ];
    const text = [
      'not json',
      shellLine(written[0]!),
      '{"at":"2","step":"woken"}',
      '{"at":3,"step":"nonsense"}',
      shellLine(written[1]!),
      '',
    ].join('\n');
    expect(readWakeLog(text)).toEqual(written);
  });

  it('[UI-113] keeps only the last entries', () => {
    const text = Array.from({ length: WAKE_LOG_LIMIT + 5 }, (_, i) => shellLine({ at: i, step: 'asked' })).join('\n');
    expect(readWakeLog(text).map((e) => e.at)).toEqual(Array.from({ length: WAKE_LOG_LIMIT }, (_, i) => i + 5));
  });

  it('[UI-113] [UI-108] each step in words, with its time and detail', () => {
    expect([
      wakeLine({ at: 1, step: 'asked' }, timeOf),
      wakeLine({ at: 2, step: 'refused', detail: 'Background App Refresh is off' }, timeOf),
      wakeLine({ at: 3, step: 'woken' }, timeOf),
      wakeLine({ at: 4, step: 'synced', detail: syncSeconds(3140) }, timeOf),
      wakeLine({ at: 5, step: 'unsynced' }, timeOf),
      wakeLine({ at: 6, step: 'expired' }, timeOf),
    ]).toEqual([
      't1 · Asked iOS for a background wake',
      't2 · iOS refused a background wake: Background App Refresh is off',
      `t3 · iOS woke ${APP_DISPLAY_NAME} in the background`,
      't4 · Up to date with the relay after 3.1\u00a0s',
      't5 · Not up to date after 20\u00a0s',
      't6 · iOS ended the wake before it was done',
    ]);
  });

  it('[UI-113] [UI-108] ADR 231: each wake’s kind, and the time iOS gave it, as the shell writes them; a line from before reads as it did', () => {
    expect([
      wakeLine({ at: 1, step: 'asked', detail: 'processing' }, timeOf),
      wakeLine({ at: 2, step: 'refused', detail: 'processing;Background App Refresh is off' }, timeOf),
      wakeLine({ at: 3, step: 'woken', detail: 'refresh;29.8' }, timeOf),
      wakeLine({ at: 4, step: 'woken', detail: 'processing;unlimited' }, timeOf),
      wakeLine({ at: 5, step: 'woken', detail: 'refresh;unknown' }, timeOf),
      wakeLine({ at: 6, step: 'refused', detail: 'Too many pending; try later' }, timeOf), // no kind: the reason whole
    ]).toEqual([
      't1 · Asked iOS for a background wake (processing)',
      't2 · iOS refused a background wake (processing): Background App Refresh is off',
      `t3 · iOS woke ${APP_DISPLAY_NAME} in the background (refresh; 29.8\u00a0s to run)`,
      `t4 · iOS woke ${APP_DISPLAY_NAME} in the background (processing; unlimited)`,
      `t5 · iOS woke ${APP_DISPLAY_NAME} in the background (refresh; time unknown)`,
      't6 · iOS refused a background wake: Too many pending; try later',
    ]);
  });

  it('[UI-113] ADR 231: a call into the page that didn’t run says the wake goes on', () => {
    expect(wakeLine({ at: 7, step: 'unreached', detail: 'the web view is gone' }, timeOf)).toBe(
      't7 · The wake’s call into the page failed: the web view is gone; it is made again when the page asks',
    );
  });

  it('[UI-113] [UI-108] ADR 208 decision 15: a wake the app ended itself, at its moment', () => {
    expect(WAKE_END_MS).toBeLessThan(30_000); // the app ends it before iOS has to, at about 30 s
    expect(wakeLine({ at: 1, step: 'ended' }, timeOf)).toBe(
      `t1 · The app didn’t finish the wake in 27\u00a0s; ${APP_DISPLAY_NAME} ended it`,
    );
  });

  it('[UI-113] ADR 208’s second amendment: how long iOS gave a wake it ended, and sync’s steps with their times; lines kept from before read as they did', () => {
    expect([
      wakeLine({ at: 1, step: 'expired', detail: '12.0' }, timeOf),
      wakeLine({ at: 2, step: 'sync', detail: syncStepDetail({ state: 'syncing' }, 2140) }, timeOf),
      wakeLine({ at: 3, step: 'sync', detail: 'the connection was lost' }, timeOf), // without its seconds
      wakeLine({ at: 4, step: 'expired' }, timeOf),
    ]).toEqual([
      't1 · iOS ended the wake after 12.0\u00a0s, before it was done',
      't2 · Sync: still syncing, at 2.1\u00a0s',
      't3 · Sync: the connection was lost',
      't4 · iOS ended the wake before it was done',
    ]);
  });

  it('[UI-113] ADR 223: a slow job, the five slowest things it waited on of a tenth of a second or more, with counts; the time hidden', () => {
    const steps = new Map([
      ['the schema', { ms: 40, count: 1 }],
      ['the database', { ms: 1_900, count: 14 }],
      ['the outline', { ms: 2_110, count: 1 }],
      ['iOS: schedule 12 reminders', { ms: 1_240, count: 1 }],
      ['the Trash', { ms: 300, count: 1 }],
      ['the rows', { ms: 300, count: 1 }],
      ['the counts', { ms: 200, count: 2 }],
    ]);
    expect([
      wakeLine(
        { at: 1, step: 'busy', detail: busyDetail({ name: 'The minute', ms: 4_210, hiddenMs: 0, steps }) },
        timeOf,
      ),
      wakeLine(
        {
          at: 2,
          step: 'busy',
          detail: busyDetail({
            name: 'Keep what is typed',
            ms: 1_288_900,
            hiddenMs: 1_280_200,
            steps: new Map([['writing', { ms: 1_288_800, count: 1 }]]),
          }),
        },
        timeOf,
      ),
      wakeLine(
        {
          at: 3,
          step: 'busy',
          detail: busyDetail({ name: 'task.complete', ms: 1_050, hiddenMs: 0, steps: new Map() }),
        },
        timeOf,
      ),
    ]).toEqual([
      't1 · Busy 4.2\u00a0s: The minute (the outline 2.1\u00a0s, the database 1.9\u00a0s ×14, iOS: schedule 12 reminders 1.2\u00a0s, the Trash 0.3\u00a0s, the rows 0.3\u00a0s)', // a tie by its label
      't2 · Busy 1288.9\u00a0s, 1280.2\u00a0s of it hidden: Keep what is typed (writing 1288.8\u00a0s)',
      't3 · Busy 1.1\u00a0s: task.complete',
    ]);
  });

  it('[UI-113] a plan that changed: its reminders, its morning summaries (Today’s notices among them) and the next one’s time, that none is planned, or that the switch is off', () => {
    const at = (iso: string) => ({ at: iso, title: 't', body: 'b' });
    const plan = {
      now: '2026-11-23T08:00:00.000Z',
      full: false,
      morningOff: false,
      reminders: [
        { ...at('2026-11-24T08:00:00.000Z'), opens: { kind: 'today' as const, taskId: null } },
        {
          ...at('2026-11-24T10:00:00.000Z'),
          opens: { kind: 'task' as const, taskId: 'a', kinds: ['due' as const], occurrence: null },
        },
        { ...at('2026-11-25T08:00:00.000Z'), opens: { kind: 'todayProblem' as const } },
      ],
    };
    const time = (ms: number) => `T${new Date(ms).toISOString().slice(11, 16)}`;
    expect([
      wakeLine({ at: 1, step: 'plan', detail: planDetail(plan) }, time),
      wakeLine({ at: 2, step: 'plan', detail: planDetail({ ...plan, reminders: [plan.reminders[1]!] }) }, time),
      wakeLine(
        { at: 3, step: 'plan', detail: planDetail({ ...plan, morningOff: true, reminders: [plan.reminders[1]!] }) },
        time,
      ),
      wakeLine({ at: 4, step: 'plan', detail: '1\t2\t2026-11-24T08:00:00.000Z' }, time), // a line kept before ADR 225
    ]).toEqual([
      'T00:00 · Planned 1 reminder and 2 morning summaries, the next at T08:00',
      'T00:00 · Planned 1 reminder; no morning summary in the next 7 days',
      'T00:00 · Planned 1 reminder; morning summary off on this device',
      'T00:00 · Planned 1 reminder and 2 morning summaries, the next at T08:00',
    ]);
  });

  it('[UI-113] the app taking a wake: how long after iOS woke it, and whether iOS had to start the app for it', () => {
    const woken = { at: 10_000, step: 'woken' } as const;
    expect(
      wakeLines(
        [
          woken,
          { at: 13_400, step: 'heard', detail: syncSeconds(3300) }, // the page loaded after the wake: started for it
          woken,
          { at: 10_200, step: 'heard', detail: syncSeconds(7_200_000) }, // open for two hours
          { at: 90_000, step: 'heard', detail: '1.0' }, // no wake within a minute before it
          { at: 90_500, step: 'heard' }, // a line kept before the age was logged
        ],
        timeOf,
      ),
    ).toEqual([
      `t10000 · iOS woke ${APP_DISPLAY_NAME} in the background`,
      't13400 · The app took the wake after 3.4\u00a0s; it had to load first',
      `t10000 · iOS woke ${APP_DISPLAY_NAME} in the background`,
      't10200 · The app took the wake after 0.2\u00a0s; it was already loaded',
      't90000 · The app took the wake',
      't90500 · The app took the wake',
    ]);
  });

  it('[UI-113] a wake not up to date says what sync was doing when the budget ran out', () => {
    expect([
      syncAtBudget(null),
      syncAtBudget({ state: 'none' }),
      syncAtBudget({ state: 'syncing' }),
      syncAtBudget({ state: 'synced', upToDateSince: 500 }),
      syncAtBudget({ state: 'lost', since: 900 }),
      syncAtBudget({ state: 'failed', problem: 'quota', detail: '' }),
      syncAtBudget({ state: 'failed', problem: 'other', detail: 'TypeError' }),
      syncAtBudget({ state: 'skipped', detail: 'Uint8Array' }),
    ]).toEqual([
      'not connected yet',
      'not connected yet',
      'still syncing',
      'connected, but no exchange since the wake',
      'the connection was lost',
      'sync failed: Relay full',
      'sync failed: TypeError',
      'still syncing, one change skipped',
    ]);
    expect(wakeLine({ at: 5, step: 'unsynced', detail: 'still syncing' }, timeOf)).toBe(
      't5 · Not up to date after 20\u00a0s: still syncing',
    );
  });
});

describe('the diagnostics’ start line and header (ADR 232 decision 2)', () => {
  const at = (n: number) => `t${n}`;

  it('[UI-113] each start writes the build, or no build in a development build', () => {
    expect(
      wakeLines(
        [
          { at: 1, step: 'started', detail: '2240' },
          { at: 2, step: 'started' },
        ],
        at,
      ),
    ).toEqual([`t1 · ${APP_DISPLAY_NAME} build 2240 started`, `t2 · ${APP_DISPLAY_NAME} started`]);
  });

  it('[UI-113] the shell’s facts read as sent, and anything else as none', () => {
    const sent = { os: 'ios', build: '2240', system: 'Version 27.2.1 (Build 24B156)', model: 'iPhone18,2' };
    const facts = { ...sent, os: 'iOS' };
    expect(readDeviceFacts(sent)).toEqual(facts);
    expect(readDeviceFacts({ ...sent, os: 'macos', model: 'Mac15,8' })).toEqual({
      ...facts,
      os: 'macOS',
      model: 'Mac15,8',
    });
    expect(readDeviceFacts({ ...sent, build: null })).toEqual({ ...facts, build: null });
    // as iOS runs it: a TestFlight build's own number beside the version; a development build's left at the version
    expect(readDeviceFacts({ ...sent, version: '0.1.0' })).toEqual(facts);
    expect(readDeviceFacts({ ...sent, build: '0.1.0', version: '0.1.0' })).toEqual({ ...facts, build: null });
    expect(readDeviceFacts({ ...sent, build: undefined, version: undefined })).toEqual({ ...facts, build: null });
    expect([
      readDeviceFacts(null),
      readDeviceFacts({ ...sent, build: 2240 }),
      readDeviceFacts({ ...sent, version: 1 }),
      readDeviceFacts({ system: 'x' }),
      readDeviceFacts({ ...sent, os: undefined }), // the shell always says its system
      readDeviceFacts({ ...sent, os: 'linux' }),
    ]).toEqual([null, null, null, null, null, null]);
  });

  it('[UI-113] the header: which build as About says it (its build number named once), system, model and when copied; the version alone without the facts', () => {
    const facts = { os: 'iOS' as const, build: '2240', system: 'Version 27.2.1 (Build 24B156)', model: 'iPhone18,2' };
    const version = 'Version 0.1.0 · Build 2240 (4a56da2)';
    expect(diagnosticsHeader(version, facts, false, '25 Nov 10:12')).toBe(
      `${APP_DISPLAY_NAME} ${version} · iOS 27.2.1 (24B156) · iPhone18,2 · Detailed timing off · copied 25 Nov 10:12`,
    );
    expect(
      diagnosticsHeader('Version 0.1.0 · Development', { ...facts, build: null, system: '27.2' }, true, 'now'),
    ).toBe(`${APP_DISPLAY_NAME} Version 0.1.0 · Development · iOS 27.2 · iPhone18,2 · Detailed timing on · copied now`);
    const mac = { os: 'macOS' as const, build: null, system: 'Version 26.1 (Build 25B78)', model: 'Mac15,8' };
    expect(diagnosticsHeader('Version 0.10.0', mac, false, 'now')).toBe(
      `${APP_DISPLAY_NAME} Version 0.10.0 · macOS 26.1 (25B78) · Mac15,8 · Detailed timing off · copied now`,
    ); // ADR 242's amendment decision 5: the Mac's log
    expect(diagnosticsHeader('Version 0.1.0 · Development', null, false, 'now')).toBe(
      `${APP_DISPLAY_NAME} Version 0.1.0 · Development · Detailed timing off · copied now`,
    );
  });
});

describe('a wake’s wait (ADR 231)', () => {
  it('[UI-108] done once sync is up to date since the wait began, not before, nor in another state', () => {
    expect(wakeSynced({ state: 'synced', upToDateSince: 500 }, 500)).toBe(true);
    expect(wakeSynced({ state: 'synced', upToDateSince: 499 }, 500)).toBe(false);
    expect(wakeSynced({ state: 'syncing' }, 500)).toBe(false);
  });
  it('[UI-108] over once the clock is WAKE_END_MS past iOS’s waking', () => {
    expect([wakeOverAt(WAKE_END_MS - 1, 0), wakeOverAt(WAKE_END_MS, 0)]).toEqual([false, true]);
  });
});
