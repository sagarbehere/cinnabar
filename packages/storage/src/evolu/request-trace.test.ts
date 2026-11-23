import { describe, expect, it } from 'vitest';
import { requestTrace, TRACE_NAMES } from './request-trace';

/** The coordinating worker's entry as it sends a request to the database worker. */
const sent = (t: ReturnType<typeof requestTrace>, attempt: string, kind: string, queuedAt: number, sentAt: number) =>
  t.add(TRACE_NAMES.sent, { attempt, kind, queuedAt, sentAt });

describe('[UI-113] each request of the database’s, as the iOS build measures it (ADR 224’s amendment of 2026-11-23)', () => {
  it('[UI-113] a request is its queue’s times joined with the database worker’s, by attempt', () => {
    const t = requestTrace();
    sent(t, 'a', 'Write/Mutate', 100, 101);
    t.add(TRACE_NAMES.ran, {
      attempt: 'a',
      startedAt: 102,
      endedAt: 7_102,
      fileOps: 23,
      fileMs: 7_000,
      slowest: { op: 'write', ms: 6_990 },
      retries: [50, 100],
    });
    t.add(TRACE_NAMES.answered, { attempt: 'a', answeredAt: 7_103 });
    expect(t.since(0)).toEqual([
      {
        kind: 'Write/Mutate',
        queuedAt: 100,
        sentAt: 101,
        answeredAt: 7_103,
        ran: {
          startedAt: 102,
          endedAt: 7_102,
          fileOps: 23,
          fileMs: 7_000,
          slowest: { op: 'write', ms: 6_990 },
          retries: [50, 100],
        },
      },
    ]);
  });

  it('[UI-113] one still running is kept with what is known; one answered before the instant is left out; sent order', () => {
    const t = requestTrace();
    sent(t, 'late', 'ApplySyncMessage', 30, 40);
    sent(t, 'old', 'Read/Query', 1, 2);
    t.add(TRACE_NAMES.answered, { attempt: 'old', answeredAt: 5 });
    sent(t, 'new', 'Read/Query', 20, 21);
    t.add(TRACE_NAMES.answered, { attempt: 'new', answeredAt: 25 });
    expect(t.since(10).map((r) => [r.kind, r.answeredAt, r.ran])).toEqual([
      ['Read/Query', 25, null],
      ['ApplySyncMessage', null, null],
    ]);
  });

  it('[UI-113] an entry it can’t read is left out, and any other name is not its own', () => {
    const t = requestTrace();
    expect(t.add('transportOpen', {})).toBe(false);
    expect(t.add(TRACE_NAMES.sent, 'not an object')).toBe(true);
    expect(t.add(TRACE_NAMES.sent, { attempt: 'x', kind: 'Read/Query' })).toBe(true); // no times
    expect(t.add(TRACE_NAMES.ran, { attempt: 'x', startedAt: 'soon' })).toBe(true);
    expect(t.add(TRACE_NAMES.answered, { answeredAt: 4 })).toBe(true); // no attempt
    expect(t.since(0)).toEqual([]);
  });

  it('[UI-113] the ring keeps the newest entries', () => {
    const t = requestTrace(2);
    sent(t, 'a', 'Read/Query', 1, 1);
    sent(t, 'b', 'Read/Query', 2, 2);
    sent(t, 'c', 'Read/Query', 3, 3);
    expect(t.since(0).map((r) => r.queuedAt)).toEqual([2, 3]);
  });
});
