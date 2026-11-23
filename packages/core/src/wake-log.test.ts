import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import {
  busyDetail,
  planDetail,
  readWakeLog,
  shownDetail,
  traceLines,
  requestsLine,
  type TracedRequest,
  syncAtBudget,
  syncSeconds,
  syncStepDetail,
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
    });
    expect(wakeLine({ at: 1, step: 'shown', detail }, timeOf)).toBe(
      't1 · Shown again: the database answered after 5.1\u00a0s (run after 5.0\u00a0s; the page paused 0.0\u00a0s at most); Evolu meanwhile: transportClose, transportOpen, requestApplySyncMessage ×2',
    );
    expect(shownDetail({ answeredMs: 1_200, ranMs: 100, pausedMs: 1_100, events: [] })).toContain(
      'Evolu logged nothing meanwhile',
    );
    expect(readWakeLog(shellLine({ at: 2, step: 'shown', detail }))).toEqual([{ at: 2, step: 'shown', detail }]); // the reader keeps it
  });

  it('[UI-113] ADR 224: the trace’s lines: what was traced, each hop’s slowest samples to the millisecond, Evolu and the page with their times', () => {
    const none = { worker: [], workerPort: [], workerTimer: [], pageTimer: [], pagePort: [] };
    const lines = traceLines({
      hiddenMs: 182_400,
      tracedMs: 9_310,
      driftMs: 0,
      device: 'Low Power Mode off, thermal state nominal, protected data available',
      life: [{ at: 0, name: 'visible' }],
      events: [{ at: 3_100, name: 'transportReplaced' }],
      hops: {
        ...none,
        database: [
          { at: 0, ms: 7_012, ran: 7_003 },
          { at: 7_300, ms: 4 },
        ],
        workerPort: [{ at: 0, ms: Infinity }],
      },
    });
    expect(lines).toEqual([
      'Traced 9.3\u00a0s after the page was shown again, hidden 182.4\u00a0s; the wall clock moved 0\u00a0ms against the monotonic one; Low Power Mode off, thermal state nominal, protected data available',
      'The database: 2 samples, worst 7012\u00a0ms, fast from +7.3\u00a0s; slow: +0.0 7012\u00a0ms (had it after 7003\u00a0ms)',
      'A worker’s message: not sampled',
      'A worker’s port: 1 samples, worst no answer, still slow at the end; slow: +0.0 no answer',
      'A worker’s timer: not sampled',
      'The page’s timer: not sampled',
      'The page’s port: not sampled',
      'Evolu: +3.1 transportReplaced',
      'The page: +0.0 visible',
    ]);
    expect(wakeLine({ at: 1, step: 'trace', detail: lines[0]! }, timeOf)).toBe(`t1 · ${lines[0]}`); // worded as written
    expect(
      busyDetail({ name: 'Plan', ms: 15_100, hiddenMs: 0, steps: new Map(), events: ['transportOpen', 'x', 'x'] }),
    ).toBe('15.1\u00a0s: Plan; Evolu meanwhile: transportOpen, x ×2');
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

  it('[UI-113] ADR 208’s second amendment: how long iOS gave a wake it ended, and sync’s steps with their times; lines kept from before read as they did', () => {
    expect([
      wakeLine({ at: 1, step: 'expired', detail: '12.0' }, timeOf),
      wakeLine({ at: 2, step: 'sync', detail: syncStepDetail('still syncing', 2140) }, timeOf),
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

describe('[UI-113] the trace’s line of the database’s requests (ADR 224’s amendment of 2026-11-23)', () => {
  const shownAt = 1_000_000;
  const files = (
    fileMs: number,
    fileOps: number,
    slowest: { op: string; ms: number } | null,
    retries: number[] = [],
  ) => ({
    startedAt: 0,
    endedAt: 0,
    fileOps,
    fileMs,
    slowest,
    retries,
  });
  const at = (s: number) => shownAt + s * 1000;
  const request = (
    kind: string,
    queued: number,
    sent: number,
    answered: number | null,
    ran: TracedRequest['ran'] = null,
  ) => ({
    kind,
    queuedAt: at(queued),
    sentAt: at(sent),
    answeredAt: answered === null ? null : at(answered),
    ran,
  });

  it('[UI-113] the slow ones by wait and run, in the order queued; the one in flight as the page was hidden before zero; one unanswered named so', () => {
    const line = requestsLine(
      [
        request('Write/Mutate', -211.4, -211.4, 7.013, files(7_010, 23, { op: 'write', ms: 7_008 })),
        request('Read/Query', 0.3, 7.013, 7.014),
        request('Read/Query', 1, 1, 1.002), // fast: counted, not named
        request('CreateSyncMessages', 0.8, 7.014, 15.026, files(12, 40, { op: 'read', ms: 3 })),
        request('ApplySyncMessage', 15.3, 15.3, null),
      ],
      { shownAt, end: at(30) },
    );
    expect(line).toBe(
      'The database’s requests: 5 from hidden to +30.0\u00a0s, 1 unanswered; slow: ' +
        '\u2212211.4 a write: waited 0\u00a0ms, ran 218413\u00a0ms (files 7010\u00a0ms in 23, slowest write 7008\u00a0ms); ' +
        '+0.3 a read: waited 6713\u00a0ms, ran 1\u00a0ms; ' +
        '+0.8 making a sync message: waited 6214\u00a0ms, ran 8012\u00a0ms (files 12\u00a0ms in 40, slowest read 3\u00a0ms); ' +
        '+15.3 applying a sync message: waited 0\u00a0ms, no answer',
    );
  });

  it('[UI-113] none slow, and the file pool’s retries when there were any; a kind it doesn’t know in Evolu’s words', () => {
    expect(
      requestsLine([request('Read/DeleteOwner', 1, 1, 1.01, files(1, 2, null, [50, 100]))], { shownAt, end: at(2) }),
    ).toBe(
      'The database’s requests: 1 from hidden to +2.0\u00a0s; none slow; the file pool retried its opening 2 times (50\u00a0ms, 100\u00a0ms)',
    );
    expect(requestsLine([request('Read/DeleteOwner', 1, 1, 1.2)], { shownAt, end: at(2) })).toContain(
      'slow: +1.0 Read/DeleteOwner: waited 0\u00a0ms, ran 200\u00a0ms',
    );
  });
});
