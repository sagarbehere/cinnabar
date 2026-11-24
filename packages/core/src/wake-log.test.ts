import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import {
  busyDetail,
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
import { partFailedDetail, stageLines, traceLines } from './trace-lines';
import type { DatabaseRequest } from '@cinnabar/storage/adapter';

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

  it('[UI-113] ADR 224: the trace’s lines (decision 3’s parts among the hops): what was traced, each hop’s slowest samples to the millisecond, Evolu and the page with their times', () => {
    const none = {
      worker: [],
      workerPort: [],
      workerTimer: [],
      agedWorker: [],
      agedWorkerTimer: [],
      pairPort: [],
      sqliteFile: [],
      sqliteFileTimer: [],
      filePool: [],
      filePoolTimer: [],
      sqliteMemory: [],
      sqliteMemoryTimer: [],
      passedPort: [],
      passedPortTimer: [],
      pageTimer: [],
      pagePort: [],
    };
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
        filePoolTimer: [{ at: 300, ms: 4_003, ran: 3_990 }],
      },
    });
    expect(lines).toEqual([
      'Traced 9.3\u00a0s after the page was shown again, hidden 182.4\u00a0s; the wall clock moved 0\u00a0ms against the monotonic one; Low Power Mode off, thermal state nominal, protected data available',
      'The database: 2 samples, worst 7012\u00a0ms, fast from +7.3\u00a0s; slow: +0.0 7012\u00a0ms (had it after 7003\u00a0ms)',
      'A worker made for this trace: its message: not sampled',
      'A worker made for this trace: its port: 1 samples, worst no answer, still slow at the end; slow: +0.0 no answer',
      'A worker made for this trace: its timer: not sampled',
      'A worker made at the start: its message: not sampled',
      'A worker made at the start: its timer: not sampled',
      'Two workers made at the start, through a port passed between them: not sampled',
      'SQLite over files of its own: its message: not sampled',
      'SQLite over files of its own: its timer: not sampled',
      'Files held open, no SQLite: its message: not sampled',
      'Files held open, no SQLite: its timer: 1 samples, worst 4003\u00a0ms, still slow at the end; slow: +0.3 4003\u00a0ms (had it after 3990\u00a0ms)',
      'SQLite in memory: its message: not sampled',
      'SQLite in memory: its timer: not sampled',
      'A worker reached through a port another worker made: its message: not sampled',
      'A worker reached through a port another worker made: its timer: not sampled',
      'The page’s timer: not sampled',
      'The page’s port: not sampled',
      'Evolu: +3.1 transportReplaced',
      'The page: +0.0 visible',
    ]);
    expect(wakeLine({ at: 1, step: 'trace', detail: lines[0]! }, timeOf)).toBe(`t1 · ${lines[0]}`); // worded as written
    expect(partFailedDetail('sqliteFile', 'setup', 'NotAllowedError: no OPFS')).toBe(
      'SQLite over files of its own: couldn’t be set up: NotAllowedError: no OPFS',
    );
    expect(partFailedDetail('filePool', 'write', 'QuotaExceededError: full')).toBe(
      'Files held open, no SQLite: a write failed: QuotaExceededError: full',
    );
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

describe('[UI-113] the measure’s lines over a span (ADR 224’s amendment)', () => {
  const origin = 1_000_000;
  const at = (seconds: number) => origin + seconds * 1000;
  const none = { requests: [], deliveries: [], gaps: [], locks: [] };
  const ran = (started: number, ended: number, fileMs = 0, fileOps = 0, retries: number[] = []) => ({
    startedAt: at(started),
    endedAt: at(ended),
    fileOps,
    fileMs,
    slowest: fileOps ? { op: 'write', ms: fileMs } : null,
    retries,
  });
  const request = (
    kind: string,
    queued: number,
    sent: number,
    answered: number | null,
    r: DatabaseRequest['ran'] = null,
  ): DatabaseRequest => ({
    kind,
    queuedAt: at(queued),
    sentAt: at(sent),
    answeredAt: answered === null ? null : at(answered),
    ran: r,
  });

  it('[UI-113] each slow request with every stage’s time; one not run yet; a fast one counted, not named', () => {
    const requests = [
      request('Read/Query', 10, 10, 17.019, ran(17.016, 17.017)), // 7 s to reach the database worker
      request('Read/Query', 11, 11, 11.002, ran(11.001, 11.001)),
      request('Write/Mutate', -0.5, 17.02, 17.03, ran(17.021, 17.028, 5, 12)),
      request('CreateSyncMessages', 14, 17.03, null),
    ];
    const [line] = stageLines({ ...none, requests }, { origin, end: at(30), since: 'hidden', missing: [] });
    expect(line).toBe(
      'The database’s requests: 4 from hidden to +30.0\u00a0s, 1 unanswered; slow: ' +
        '\u22120.5 a write: waited 17520\u00a0ms, to the database worker 1\u00a0ms, ran 7\u00a0ms (files 5\u00a0ms in 12, slowest write 5\u00a0ms), back 2\u00a0ms; ' +
        '+10.0 a read: waited 0\u00a0ms, to the database worker 7016\u00a0ms, ran 1\u00a0ms (files 0\u00a0ms in 0), back 2\u00a0ms; ' +
        '+14.0 making a sync message: waited 3030\u00a0ms, not run yet',
    );
  });

  it('[UI-113] late deliveries, threads not running (hidden, or busy) and late locks, each the slowest in the order it came; none said so', () => {
    const lines = stageLines(
      {
        ...none,
        deliveries: [
          { message: 'Query', to: 'coordinator', postedAt: at(0), receivedAt: at(10) },
          { message: 'Request', to: 'database', postedAt: at(10), receivedAt: at(17.016) },
        ],
        gaps: [
          { in: 'page', at: at(0), ms: 533_500 },
          { in: 'database', at: at(17), ms: 540_000 },
        ],
        locks: [{ name: 'cinnabar:local-state', in: 'page', requestedAt: at(0.1), grantedAt: at(1.1) }],
      },
      { origin, end: at(4.1), since: 'its start', missing: [] },
    );
    expect(lines.slice(1)).toEqual([
      'Evolu’s messages delivered late: +0.0 Query to the coordinator 10000\u00a0ms; +10.0 Request to the database worker 7016\u00a0ms',
      'Threads not running: the page 533500\u00a0ms until +0.0; the database worker 540000\u00a0ms until +17.0',
      'Locks granted late: +0.1 cinnabar:local-state for the page after 1000\u00a0ms',
    ]);
    expect(stageLines(none, { origin, end: at(1), since: 'its start', missing: [] })).toEqual([
      'The database’s requests: 0 from its start to +1.0\u00a0s; none slow',
      'Evolu’s messages delivered late: none',
      'Threads not running: none',
      'Locks granted late: none',
    ]);
  });

  it('[UI-113] the file pool’s retries, a kind it doesn’t know in Evolu’s words, and what wasn’t collected', () => {
    const lines = stageLines(
      { ...none, requests: [request('Read/DeleteOwner', 1, 1, 1.2, ran(1.1, 1.15, 0, 0, [50, 100]))] },
      { origin, end: at(2), since: 'its start', missing: ['database'] },
    );
    expect(lines[0]).toContain('slow: +1.0 Read/DeleteOwner: waited 0\u00a0ms, to the database worker 100\u00a0ms');
    expect(lines[0]).toMatch(/; the file pool retried its opening 2 times \(50\u00a0ms, 100\u00a0ms\)$/);
    expect(lines.at(-1)).toBe('Not collected: the database worker didn’t answer in time');
    expect(stageLines(none, { origin, end: at(1), since: 'hidden', missing: ['page'] }).at(-1)).toBe(
      'The measure isn’t in this build',
    );
  });
});
