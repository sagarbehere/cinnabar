// [UI-113] ADR 232 decision 5: the page's side of *Detailed timing*: its own measure told at once, each of Evolu's workers
// through the measure's channel, a worker started before the first switch reached by that post, and one started later
// answered when it says hello.
import { afterAll, describe, expect, it } from 'vitest';
import { TRACE_CHANNEL, TRACE_KEYS } from './request-trace';
import { isDetailedTiming, setDetailedTiming } from './web';

/** A worker's end of the channel, keeping what the page tells it. */
function worker() {
  const heard: unknown[] = [];
  const channel = new BroadcastChannel(TRACE_CHANNEL);
  channel.onmessage = (e: MessageEvent) => void heard.push(e.data);
  return { heard, channel };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('Detailed timing, the page’s side (ADR 232 decision 5)', () => {
  const own: boolean[] = [];
  (globalThis as Record<symbol, unknown>)[Symbol.for(TRACE_KEYS.detailed)] = (on: boolean) => void own.push(on);
  const early = worker(); // started with the page, before the switch was first touched
  let late: ReturnType<typeof worker> | null = null;
  afterAll(() => {
    early.channel.close();
    late?.channel.close();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for(TRACE_KEYS.detailed)]; // the measure this test put in
  });

  it('[UI-113] turned on: the page’s own measure at once, and a worker started before it, by the channel', async () => {
    setDetailedTiming(true);
    await settle();
    expect([isDetailedTiming(), own, early.heard]).toEqual([true, [true], [{ detailed: true }]]);
  });

  it('[UI-113] a worker started later says hello and is told the state; turned off, every worker hears it', async () => {
    late = worker(); // started after the switch was turned on: it missed that post
    late.channel.postMessage({ hello: 'database' });
    await settle();
    expect(late.heard).toEqual([{ detailed: true }]);
    setDetailedTiming(false);
    await settle();
    expect([isDetailedTiming(), own.at(-1), early.heard.at(-1), late.heard.at(-1)]).toEqual([
      false,
      false,
      { detailed: false },
      { detailed: false },
    ]);
  });
});
