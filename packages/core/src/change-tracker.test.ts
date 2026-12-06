import { describe, expect, it } from 'vitest';
import { trackChanges } from './change-tracker';
import { createSerialQueue } from './serial-queue';

/** A tracker on core's real queue, its refreshes and repairs written to one list. */
function onQueue(o: { wrapped?: boolean; refreshFails?: () => boolean } = {}) {
  const events: string[] = [];
  const queue = createSerialQueue({ report: (_error, job) => void events.push(`reported ${job}`) });
  const tracker = trackChanges({
    post: queue.post,
    refresh: async () => {
      if (o.refreshFails?.()) throw new Error('refresh failed');
      events.push('refresh');
    },
    maintenance: async () => void events.push('repairs'),
    ...(o.wrapped
      ? {
          wrap: async (job: () => Promise<void>) => {
            events.push('wrapped');
            await job();
          },
        }
      : {}),
  });
  return { events, queue, tracker };
}

describe('the change tracker (ADR 057, ADR 250 decision 16)', () => {
  it('[SYNC-03] a burst of changes from elsewhere: one job, the repairs, then one refresh', async () => {
    const { events, queue, tracker } = onQueue();
    for (let i = 0; i < 5; i++) tracker.changed();
    expect(tracker.upToDate()).toBe(false);
    await queue.settled();
    expect(events).toEqual(['repairs', 'refresh']);
    expect(tracker.upToDate()).toBe(true);
  });

  it('[SYNC-03] a step’s own write is caught up at the step’s end; the job it posted only repairs', async () => {
    const { events, queue, tracker } = onQueue();
    await queue.enqueue(async () => {
      tracker.changed(); // the write's signal, before its mutate resolves
      await tracker.catchUp();
    });
    await queue.settled();
    expect(events).toEqual(['refresh', 'repairs']);
  });

  it('[SYNC-03] the job for a change from elsewhere runs inside `wrap`', async () => {
    const { events, queue, tracker } = onQueue({ wrapped: true });
    tracker.changed();
    await queue.settled();
    expect(events).toEqual(['wrapped', 'repairs', 'refresh']);
  });

  it('[SYNC-03] start: hears changes from then on, and queues the repairs as the next job', async () => {
    const { events, queue, tracker } = onQueue();
    let signal = () => undefined as void;
    tracker.start((listener) => (signal = listener));
    await queue.settled();
    signal();
    await queue.settled();
    expect(events).toEqual(['repairs', 'repairs', 'refresh']);
  });

  it('[SYNC-03] a refresh that fails is reported, and the next catch-up tries again', async () => {
    let failing = true;
    const { events, queue, tracker } = onQueue({ refreshFails: () => failing });
    tracker.changed();
    await queue.settled();
    expect(events).toEqual(['repairs', 'reported Show the changes']);
    failing = false;
    await queue.enqueue(() => tracker.catchUp());
    expect(events.at(-1)).toBe('refresh');
    expect(tracker.upToDate()).toBe(true);
  });
});
