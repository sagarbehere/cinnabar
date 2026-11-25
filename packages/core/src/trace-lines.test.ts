import { describe, expect, it } from 'vitest';
import type { DatabaseRequest } from '@cinnabar/storage/adapter';
import { stageLines, traceLines } from './trace-lines';
import { busyDetail, wakeLines } from './wake-log';

const timeOf = (at: number) => `t${at}`;
const wakeLine = (step: 'trace', detail: string) => wakeLines([{ at: 1, step, detail }], timeOf)[0];

describe('the unlock trace’s lines (ADR 224’s amendment)', () => {
  it('[UI-113] ADR 232 decision 5: the hops fast throughout in one line; a hide that ended the trace, said', () => {
    const lines = traceLines({
      hiddenMs: 351_000,
      tracedMs: 100,
      driftMs: -1,
      device: null,
      life: [],
      events: [],
      hops: {
        database: [{ at: 0, ms: 423, ran: 422 }],
        pageTimer: [{ at: 0, ms: 13 }],
        pagePort: [{ at: 0, ms: 9 }],
      },
      hiddenAgainMs: 100,
    });
    expect(lines.slice(1, 4)).toEqual([
      'Hidden again at +0.1\u00a0s: the trace ended',
      'The database: 1 samples, worst 423\u00a0ms, still slow at the end; slow: +0.0 423\u00a0ms (had it after 422\u00a0ms)',
      'Fast throughout, worst 13\u00a0ms: the page’s timer, the page’s port',
    ]);
  });

  it('[UI-113] ADR 224: the trace’s lines: what was traced, each hop’s slowest samples to the millisecond, Evolu and the page with their times', () => {
    const lines = traceLines({
      hiddenMs: 182_400,
      tracedMs: 9_310,
      driftMs: 0,
      device: 'Low Power Mode off, thermal state nominal, protected data available',
      life: [{ at: 0, name: 'visible' }],
      events: [{ at: 3_100, name: 'transportReplaced' }],
      hops: {
        database: [
          { at: 0, ms: 7_012, ran: 7_003 },
          { at: 7_300, ms: 4 },
        ],
        pageTimer: [],
        pagePort: [{ at: 0, ms: Infinity }],
      },
    });
    expect(lines).toEqual([
      'Traced 9.3\u00a0s after the page was shown again, hidden 182.4\u00a0s; the wall clock moved 0\u00a0ms against the monotonic one; Low Power Mode off, thermal state nominal, protected data available',
      'The database: 2 samples, worst 7012\u00a0ms, fast from +7.3\u00a0s; slow: +0.0 7012\u00a0ms (had it after 7003\u00a0ms)',
      'The page’s timer: not sampled',
      'The page’s port: 1 samples, worst no answer, still slow at the end; slow: +0.0 no answer',
      'Evolu: +3.1 transportReplaced',
      'The page: +0.0 visible',
    ]);
    expect(wakeLine('trace', lines[0]!)).toBe(`t1 · ${lines[0]}`); // worded as written
    expect(
      busyDetail({ name: 'Plan', ms: 15_100, hiddenMs: 0, steps: new Map(), events: ['transportOpen', 'x', 'x'] }),
    ).toBe('15.1\u00a0s: Plan; Evolu meanwhile: transportOpen, x ×2');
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
      { origin, end: at(4.1), since: { job: 'Open view' }, missing: [] },
    );
    expect(lines.slice(1)).toEqual([
      'Evolu’s messages delivered late: +0.0 Query to the coordinator 10000\u00a0ms; +10.0 Request to the database worker 7016\u00a0ms',
      'Threads not running: the page 533500\u00a0ms until +0.0; the database worker 540000\u00a0ms until +17.0',
      'Locks granted late: +0.1 cinnabar:local-state for the page after 1000\u00a0ms',
    ]);
    expect(stageLines(none, { origin, end: at(1), since: { job: 'Open view' }, missing: [] })).toEqual([
      'The database’s requests: 0 from the start of “Open view” to +1.0\u00a0s; none slow',
      'Evolu’s messages delivered late: none',
      'Threads not running: none',
      'Locks granted late: none',
    ]);
  });

  it('[UI-113] the file pool’s retries, a kind it doesn’t know in Evolu’s words, and what wasn’t collected', () => {
    const lines = stageLines(
      { ...none, requests: [request('Read/DeleteOwner', 1, 1, 1.2, ran(1.1, 1.15, 0, 0, [50, 100]))] },
      { origin, end: at(2), since: { job: 'Open view' }, missing: ['database'] },
    );
    expect(lines[0]).toContain('slow: +1.0 Read/DeleteOwner: waited 0\u00a0ms, to the database worker 100\u00a0ms');
    expect(lines[0]).toMatch(/; the file pool retried its opening 2 times \(50\u00a0ms, 100\u00a0ms\)$/);
    expect(lines.at(-1)).toBe('Not collected: the database worker didn’t answer in time');
    expect(stageLines(none, { origin, end: at(1), since: 'hidden', missing: ['page'] }).at(-1)).toBe(
      'The measure isn’t in this build',
    );
  });
});
