import type { ConsoleEntry } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { eventName, eventRing, ringOutput } from './events';
import { requestTrace, TRACE_NAMES } from './request-trace';

const entry = (method: ConsoleEntry['method'], args: unknown[], path: string[] = ['shared']): ConsoleEntry => ({
  method,
  path,
  args,
});

describe('[UI-113] what Evolu did lately', () => {
  it('[UI-113] an entry is named by its message, else by where it came from', () => {
    expect(eventName(entry('debug', ['transportOpen', { url: 'wss://x' }]))).toBe('transportOpen');
    expect(eventName(entry('debug', [{ gap: 5 }], ['shared', 'sync']))).toBe('shared/sync');
    expect(eventName(entry('warn', [], []))).toBe('warn');
  });

  it('[UI-113] the ring keeps the newest, and gives those since an instant, oldest first', () => {
    const ring = eventRing(3);
    for (const [at, name] of [
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
      [4, 'd'],
    ] as const)
      ring.add({ at, name });
    expect(ring.since(0).map((e) => e.name)).toEqual(['b', 'c', 'd']);
    expect(ring.since(3).map((e) => e.name)).toEqual(['c', 'd']);
  });

  it('[UI-113] the workers’ entries go into the ring, not the page’s own (its queries and answers); only what the browser console showed before still goes there', () => {
    const ring = eventRing();
    const shown: string[] = [];
    const out = ringOutput(ring, { write: (e) => void shown.push(eventName(e)) }, () => 7, requestTrace());
    for (const m of ['trace', 'debug', 'log', 'info', 'warn', 'error'] as const) out.write(entry(m, [m]));
    out.write(entry('debug', ['queryBatch'], ['cinnabar', 'Evolu'])); // the page's own: the app's reads
    out.write(entry('debug', ['transportOpen'], ['cinnabar', 'SharedWorker']));
    expect(ring.since(7).map((e) => e.name)).toEqual([
      'trace',
      'debug',
      'log',
      'info',
      'warn',
      'error',
      'transportOpen',
    ]);
    expect(shown).toEqual(['log', 'info', 'warn', 'error']);
  });

  it('[UI-113] the iOS build’s entries of each request go to their own ring, never among the events', () => {
    const ring = eventRing();
    const requests = requestTrace();
    const out = ringOutput(ring, { write: () => {} }, () => 7, requests);
    out.write(entry('debug', [TRACE_NAMES.sent, { attempt: 'a', kind: 'Read/Query', queuedAt: 1, sentAt: 2 }]));
    out.write(entry('debug', ['transportOpen']));
    expect(ring.since(0).map((e) => e.name)).toEqual(['transportOpen']);
    expect(requests.since(0)).toHaveLength(1);
  });
});
