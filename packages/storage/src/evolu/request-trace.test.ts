import { describe, expect, it } from 'vitest';
import { requestTrace, TRACE_NAMES } from './request-trace';

/** The coordinating worker's entry as it sends a request to the database worker. */
const sent = (t: ReturnType<typeof requestTrace>, attempt: string, kind: string, queuedAt: number, sentAt: number) =>
  t.add(TRACE_NAMES.sent, { attempt, kind, queuedAt, sentAt });

describe('[UI-113] the iOS build’s measure of every stage, as collected (ADR 224’s amendment)', () => {
  it('[UI-113] a request is its queue’s times joined with the database worker’s and its answer’s receipt, by attempt', () => {
    const t = requestTrace();
    sent(t, 'a', 'Write/Mutate', 100, 101);
    t.add(TRACE_NAMES.ran, {
      attempt: 'a',
      startedAt: 7_101,
      endedAt: 7_104,
      fileOps: 23,
      fileMs: 2,
      slowest: { op: 'write', ms: 1 },
      retries: [50, 100],
    });
    t.add(TRACE_NAMES.answered, { attempt: 'a', answeredAt: 7_106 });
    expect(t.between(0, 10_000).requests).toEqual([
      {
        kind: 'Write/Mutate',
        queuedAt: 100,
        sentAt: 101,
        answeredAt: 7_106,
        ran: {
          startedAt: 7_101,
          endedAt: 7_104,
          fileOps: 23,
          fileMs: 2,
          slowest: { op: 'write', ms: 1 },
          retries: [50, 100],
        },
      },
    ]);
  });

  it('[UI-113] within a span: a request answered in it or not yet, queued before its end; the others left out; sent order', () => {
    const t = requestTrace();
    sent(t, 'late', 'ApplySyncMessage', 30, 40);
    sent(t, 'old', 'Read/Query', 1, 2);
    t.add(TRACE_NAMES.answered, { attempt: 'old', answeredAt: 5 });
    sent(t, 'new', 'Read/Query', 20, 21);
    t.add(TRACE_NAMES.answered, { attempt: 'new', answeredAt: 25 });
    sent(t, 'after', 'Read/Query', 90, 91);
    expect(t.between(10, 50).requests.map((r) => [r.kind, r.answeredAt])).toEqual([
      ['Read/Query', 25],
      ['ApplySyncMessage', null],
    ]);
  });

  it('[UI-113] late deliveries, gaps and late locks, each that ended within the span', () => {
    const t = requestTrace();
    t.add(TRACE_NAMES.delivered, { message: 'Query', to: 'coordinator', postedAt: 0, receivedAt: 10_000 });
    t.add(TRACE_NAMES.delivered, { message: 'Request', to: 'database', postedAt: 0, receivedAt: 90_000 });
    t.add(TRACE_NAMES.gap, { in: 'page', at: 5, ms: 533_000 });
    t.add(TRACE_NAMES.lock, { name: 'cinnabar:local-state', in: 'page', requestedAt: 100, grantedAt: 1_100 });
    expect(t.between(0, 20_000)).toEqual({
      requests: [],
      deliveries: [{ message: 'Query', to: 'coordinator', postedAt: 0, receivedAt: 10_000 }],
      gaps: [{ in: 'page', at: 5, ms: 533_000 }],
      locks: [{ name: 'cinnabar:local-state', in: 'page', requestedAt: 100, grantedAt: 1_100 }],
    });
  });

  it('[UI-113] an entry it can’t read, or of a name not its own, is left out', () => {
    const t = requestTrace();
    t.add('transportOpen', {});
    t.add(TRACE_NAMES.sent, 'not an object');
    t.add(TRACE_NAMES.sent, { attempt: 'x', kind: 'Read/Query' }); // no times
    t.add(TRACE_NAMES.ran, { attempt: 'x', startedAt: 'soon', endedAt: 2 });
    t.add(TRACE_NAMES.answered, { answeredAt: 4 }); // no attempt
    t.add(TRACE_NAMES.gap, { in: 'page', at: 5 }); // no length
    expect(t.between(0, 100)).toEqual({ requests: [], deliveries: [], gaps: [], locks: [] });
  });

  it('[UI-113] the ring keeps the newest entries', () => {
    const t = requestTrace(2);
    sent(t, 'a', 'Read/Query', 1, 1);
    sent(t, 'b', 'Read/Query', 2, 2);
    sent(t, 'c', 'Read/Query', 3, 3);
    expect(t.between(0, 100).requests.map((r) => r.queuedAt)).toEqual([2, 3]);
  });

  it('[UI-113] a collection’s reader with no cap keeps every entry (three rings of up to 5,000 each)', () => {
    const t = requestTrace(Infinity);
    for (let i = 0; i < 12_000; i++) sent(t, `a${i}`, 'Read/Query', i, i);
    expect(t.between(0, 20_000).requests).toHaveLength(12_000);
  });
});
