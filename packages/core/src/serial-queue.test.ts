import { describe, expect, it } from 'vitest';
import { createSerialQueue, oneWaiting } from './serial-queue';

/** A queue whose reports and turns go to one list of events, in the order they happened. */
function recorded() {
  const events: string[] = [];
  const queue = createSerialQueue({
    report: (error, job) => void events.push(`reported ${String(job)}: ${(error as Error).message}`),
  });
  /** A job that logs its start, waits for `gate`, then logs its end. */
  const step =
    (name: string, gate: Promise<unknown> = Promise.resolve()) =>
    async () => {
      events.push(`${name} starts`);
      await gate;
      events.push(`${name} ends`);
      return name;
    };
  return { events, queue, step };
}

/** A promise and the function that resolves it. */
function opened() {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  return { gate, open };
}

describe('the serial queue (ADR 053, ADR 250 decision 16)', () => {
  it('[CMD-47] a job starts only once the one queued before it has settled, however long it takes', async () => {
    const { events, queue, step } = recorded();
    const slow = opened();
    const first = queue.enqueue(step('first', slow.gate), 'first');
    const second = queue.enqueue(step('second'), 'second');
    await Promise.resolve();
    expect(events).toEqual(['first starts']);
    slow.open();
    expect(await Promise.all([first, second])).toEqual(['first', 'second']);
    expect(events).toEqual(['first starts', 'first ends', 'second starts', 'second ends']);
  });

  it('[CMD-47] a failed job is reported by its name, resolves to undefined, and the next still runs', async () => {
    const { events, queue, step } = recorded();
    const failed = queue.enqueue(() => {
      throw new Error('no such task');
    }, 'task.complete');
    queue.post(step('after'), 'after');
    expect(await failed).toBeUndefined();
    await queue.settled();
    expect(events).toEqual(['reported task.complete: no such task', 'after starts', 'after ends']);
  });

  it('[CMD-47] enqueueOrThrow hands its error to its caller, unreported, and the queue goes on', async () => {
    const { events, queue, step } = recorded();
    const thrown = queue.enqueueOrThrow(async () => {
      throw new Error('start failed');
    }, 'Start');
    await expect(thrown).rejects.toThrow('start failed');
    await queue.enqueue(step('next'));
    expect(events).toEqual(['next starts', 'next ends']);
  });

  it('[CMD-47] settled waits for the jobs that jobs posted as they ran', async () => {
    const { events, queue, step } = recorded();
    queue.post(async () => {
      events.push('outer');
      queue.post(step('posted inside'), 'posted inside');
    }, 'outer');
    await queue.settled();
    expect(events).toEqual(['outer', 'posted inside starts', 'posted inside ends']);
  });

  it('[CMD-47] marks: the oldest job still waiting, until every job queued so far has settled', async () => {
    const { queue, step } = recorded();
    const slow = opened();
    const both = [queue.enqueue(step('a', slow.gate)), queue.enqueue(step('b'))];
    expect(queue.queuedSoFar()).toBe(2);
    expect(queue.oldestWaiting()).toBe(0);
    slow.open();
    await Promise.all(both);
    expect(queue.oldestWaiting()).toBeNull();
  });

  it('[CMD-47] `around` runs every job in its turn, by name, and decides what a failure becomes', async () => {
    const turns: string[] = [];
    const queue = createSerialQueue({
      report: () => undefined,
      around: async (job, name, failed) => {
        turns.push(`begin ${name}`);
        try {
          return await job();
        } catch (error) {
          return failed(error);
        } finally {
          turns.push(`end ${name}`);
        }
      },
    });
    await queue.enqueue(() => 1, 'one');
    await queue.enqueue(() => {
      throw new Error('x');
    });
    expect(turns).toEqual(['begin one', 'end one', 'begin a change', 'end a change']);
  });

  it('[CMD-28] what a dispatch queues inside a job runs in that job’s turn, before jobs queued after it', async () => {
    const { events, queue, step } = recorded();
    const job = queue.enqueue(async () => {
      queue.post(step('queued after the dispatch'), 'later');
      await queue.within(() => queue.post(step('from the dispatch'), 'dispatched'));
      events.push('the job ends');
    });
    await job;
    await queue.settled();
    expect(events).toEqual([
      'from the dispatch starts',
      'from the dispatch ends',
      'the job ends',
      'queued after the dispatch starts',
      'queued after the dispatch ends',
    ]);
  });

  it('[CMD-47] oneWaiting: calls before its turn run the job once; a call during the job posts it again', async () => {
    const { events, queue } = recorded();
    let poke = () => undefined as void;
    let runs = 0;
    poke = oneWaiting(
      queue.post,
      async () => {
        runs++;
        events.push(`run ${runs}`);
        if (runs === 1) poke();
      },
      'Catch up',
    );
    poke();
    poke();
    poke();
    await queue.settled();
    expect(events).toEqual(['run 1', 'run 2']);
  });
});
