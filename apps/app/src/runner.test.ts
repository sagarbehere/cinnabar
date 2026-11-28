import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { DATABASE_STEP, jobMeasure, type SlowJob } from './job-measure';
import { commandJob, createRunner, oneWaiting, type Runner } from './runner';

const later = (ms: number, value: string, log: string[]) =>
  new Promise<string>((resolve) =>
    setTimeout(() => {
      log.push(value);
      resolve(value);
    }, ms),
  );

const noBusy = { afterMs: 1_000, longMs: 30_000, show: () => {} };

describe('the serial queue (ADR 053)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[CMD-47] runs jobs one after another, in the order they were queued, and returns each result', async () => {
    const log: string[] = [];
    const { enqueue } = createRunner({ report: vi.fn(), busy: noBusy });
    const a = enqueue(() => later(30, 'a', log));
    const b = enqueue(() => later(10, 'b', log)); // shorter, but queued second
    await vi.advanceTimersByTimeAsync(50);
    expect(await a).toBe('a');
    expect(await b).toBe('b');
    expect(log).toEqual(['a', 'b']);
  });

  it('[CMD-28] [CMD-47] B-160: what a dispatch inside a job queues runs in that job’s turn, in order, before jobs queued earlier behind it; a failure is reported, or the caller’s', async () => {
    const log: string[] = [];
    const report = vi.fn();
    const runner = createRunner({ report, busy: noBusy });
    let inner: Promise<unknown>[] = [];
    const key = runner.enqueue(async () => {
      log.push('key');
      await runner.within(() => {
        // as the entry row's Enter, dispatched at the key's turn, queues its task and its end
        inner = [
          runner.enqueue(() => void log.push('submit')),
          runner.enqueue(() => {
            throw new Error('refused');
          }, 'Bad'),
          runner.enqueueOrThrow(() => {
            throw new Error('mine');
          }, 'Thrown'),
          runner.enqueue(() => void log.push('end')),
        ];
      });
      log.push('key done');
    });
    const esc = runner.enqueue(() => void log.push('esc')); // pressed after the key, queued while it waited
    await key;
    await esc;
    expect(log).toEqual(['key', 'submit', 'end', 'key done', 'esc']);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'refused' }), 'Bad');
    await expect(inner[2]).rejects.toThrow('mine'); // enqueueOrThrow's error is its caller's
    const after = runner.enqueue(() => void log.push('after')); // outside a dispatch: the queue's tail again
    await runner.settled();
    await after;
    expect(log.at(-1)).toBe('after');
  });

  it('[CMD-28] [CMD-47] B-160 review F1 and F4 of 043eabb: a post inside a dispatch runs in the turn and leaves the chain whole; a dispatch that throws still runs what it queued', async () => {
    const log: string[] = [];
    const runner = createRunner({ report: vi.fn(), busy: noBusy });
    let release = () => {};
    const key = runner.enqueue(async () => {
      await runner.within(() => runner.post(() => void log.push('posted')));
      await new Promise<void>((resolve) => {
        release = resolve;
      }); // the key's job still running
      log.push('key done');
    });
    await vi.advanceTimersByTimeAsync(0); // the key's job past its dispatch, still running
    const esc = runner.enqueue(() => void log.push('esc')); // pressed now: behind the key's job
    const next = runner.enqueue(() => void log.push('next'));
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['posted']); // neither later job ran beside the key's
    release();
    await Promise.all([key, esc, next]);
    expect(log).toEqual(['posted', 'key done', 'esc', 'next']);
    let queued: Promise<unknown> = Promise.resolve();
    const thrown = runner.within(() => {
      queued = runner.enqueue(() => void log.push('before the throw'));
      throw new Error('handler');
    });
    await expect(thrown).rejects.toThrow('handler');
    await queued;
    expect(log.at(-1)).toBe('before the throw');
    await runner.settled();
  });

  it('[CMD-47] `settled` resolves once the queue is empty: after jobs posted by running jobs too, past a failed one; at once when nothing is queued (R-440, review F4 of c18cad5)', async () => {
    const log: string[] = [];
    const report = vi.fn();
    const runner = createRunner({ report, busy: noBusy });
    let done = false;
    await runner.settled(); // nothing queued
    runner.post(async () => {
      await later(10, 'first', log);
      runner.post(async () => {
        await later(10, 'second', log);
        runner.post(() => later(10, 'third', log));
        throw new Error('boom'); // reported; what it posted still runs
      });
    });
    const settling = runner.settled().then(() => void (done = true));
    await vi.advanceTimersByTimeAsync(15);
    expect([log, done]).toEqual([['first'], false]);
    await vi.advanceTimersByTimeAsync(30);
    await settling;
    expect([log, done, report.mock.calls.length]).toEqual([['first', 'second', 'third'], true, 1]);
  });

  it('[CMD-47] `oneWaiting`: calls before its job’s turn run it once; a call during the job posts another (R-481)', async () => {
    const log: string[] = [];
    const runner = createRunner({ report: vi.fn(), busy: noBusy });
    let runs = 0;
    let poke: () => void = () => undefined;
    const job = async () => {
      runs++;
      if (runs === 1) poke(); // during the first run: waits for a turn of its own
      await later(10, `run ${runs}`, log);
    };
    poke = oneWaiting(runner.post, job, 'a job');
    runner.post(() => later(10, 'before', log)); // holds the queue, so the next three calls wait
    poke();
    poke();
    poke();
    await vi.advanceTimersByTimeAsync(100);
    await runner.settled();
    expect(log).toEqual(['before', 'run 1', 'run 2']);
  });

  it('[CMD-47] R-319: `after` runs at the end of every job, in its turn before the next, a failed one too; its failure is the job’s', async () => {
    const log: string[] = [];
    const report = vi.fn();
    let failAfter = false;
    const { enqueue } = createRunner({
      report,
      busy: noBusy,
      after: () => {
        log.push('after');
        if (failAfter) throw new Error('after failed');
      },
    });
    const a = enqueue(() => later(30, 'a', log), 'A');
    const b = enqueue(() => {
      log.push('b');
      throw new Error('b failed');
    }, 'B');
    await vi.advanceTimersByTimeAsync(50);
    expect([await a, await b]).toEqual(['a', undefined]);
    expect(log).toEqual(['a', 'after', 'b', 'after']);
    failAfter = true;
    expect(await enqueue(() => 'c', 'C')).toBeUndefined();
    expect(report.mock.calls.map(([e, job]) => [(e as Error).message, job])).toEqual([
      ['b failed', 'B'],
      ['after failed', 'C'],
    ]);
  });

  it('[CMD-47] a job that throws is reported, once, and its promise resolves to undefined; the next job still runs', async () => {
    const report = vi.fn();
    const { enqueue } = createRunner({ report, busy: noBusy });
    const boom = new Error('boom');
    const failed = enqueue(() => {
      throw boom;
    }, 'Set do date');
    const next = enqueue(() => 'ran');
    expect(await failed).toBeUndefined(); // no unhandled rejection for callers that don't wait
    expect(await next).toBe('ran');
    expect(report).toHaveBeenCalledWith(boom, 'Set do date');
  });

  it("[UI-73] ADR 159: a job queued with enqueueOrThrow waits its turn, and its error is the caller's, not reported; the queue goes on", async () => {
    const report = vi.fn();
    const log: string[] = [];
    const { enqueue, enqueueOrThrow } = createRunner({ report, busy: noBusy });
    const first = enqueue(() => later(10, 'first', log));
    const boom = new Error('boom');
    const start = enqueueOrThrow(() => {
      log.push('start');
      throw boom;
    }, 'Open the account');
    const caught = start.catch((e: unknown) => e);
    const next = enqueue(() => 'ran');
    await vi.advanceTimersByTimeAsync(20);
    expect(await first).toBe('first');
    expect(await caught).toBe(boom);
    expect(await next).toBe('ran');
    expect(log).toEqual(['first', 'start']);
    expect(report).not.toHaveBeenCalled();
  });

  it('ADR 159: a job queued with enqueueOrThrow, slower than any timer, finishes, and the job behind it waits', async () => {
    const report = vi.fn();
    const log: string[] = [];
    const { enqueue, enqueueOrThrow } = createRunner({ report, busy: noBusy });
    const start = enqueueOrThrow(() => later(60_000, 'start', log), 'Open the account');
    const next = enqueue(() => void log.push('next'));
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await start).toBe('start');
    await next;
    expect(log).toEqual(['start', 'next']);
    expect(report).not.toHaveBeenCalled();
  });

  it('[CMD-47] ADR 177: a slow job is never released: the next starts only once it has settled, and slowness is reported to nobody', async () => {
    const report = vi.fn();
    const log: string[] = [];
    const { enqueue } = createRunner({ report, busy: noBusy });
    const slow = enqueue(() => later(120_000, 'slow', log), 'Complete');
    const next = enqueue(() => void log.push('next'));
    await vi.advanceTimersByTimeAsync(119_999);
    expect(log).toEqual([]); // two minutes in, nothing behind it has run
    await vi.advanceTimersByTimeAsync(1);
    expect(await slow).toBe('slow');
    await next;
    expect(log).toEqual(['slow', 'next']);
    expect(report).not.toHaveBeenCalled();
  });

  it('[UI-92] a slow job is working after afterMs and long after longMs, and idle once it settles; a quick one shows nothing', async () => {
    const shown: string[] = [];
    const { enqueue } = createRunner({ report: vi.fn(), busy: { ...noBusy, show: (s) => shown.push(s) } });
    const quick = enqueue(() => later(999, 'quick', []));
    await vi.advanceTimersByTimeAsync(999);
    await quick;
    expect(shown).toEqual([]);
    const slow = enqueue(() => later(40_000, 'slow', []));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(shown).toEqual(['working']);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(shown).toEqual(['working', 'long']);
    await vi.advanceTimersByTimeAsync(10_000);
    await slow;
    expect(shown).toEqual(['working', 'long', 'idle']);
  });

  it('[UI-113] ADR 223: a job that showed "Working…" is reported as it ends, with what it waited on; a quick one, and a step outside a job, are not', async () => {
    const slowJobs: SlowJob[] = [];
    const measure = jobMeasure({
      now: () => Date.now(),
      hiddenTotalMs: () => 0,
      listeners: [{ ended: ({ slow, ...j }) => void (slow && slowJobs.push(j)) }],
    });
    const runner = createRunner({ report: vi.fn(), busy: noBusy, measure });
    expect(await runner.timed('outside', async () => 'ran')).toBe('ran');
    const quick = runner.enqueue(() => runner.timed('the rows', () => later(500, 'quick', [])), 'Quick');
    await vi.advanceTimersByTimeAsync(500);
    await quick;
    const slow = runner.enqueue(async () => {
      await runner.timed('the outline', () => later(1_500, 'a', []));
      await runner.timed('the counts', () => later(300, 'b', []));
      await runner.timed('the outline', () => later(200, 'c', [])); // a label twice: its total and count
    }, 'The minute');
    await vi.advanceTimersByTimeAsync(2_000);
    await slow;
    expect(slowJobs.map((j) => ({ ...j, steps: [...j.steps] }))).toEqual([
      {
        name: 'The minute',
        ms: 2_000,
        hiddenMs: 0,
        steps: [
          ['the outline', { ms: 1_700, count: 2 }],
          ['the counts', { ms: 300, count: 1 }],
        ],
      },
    ]);
  });

  it("[UI-92] a job's time counts from its own turn, not from when it was queued: two jobs of 0.9 s each show nothing", async () => {
    const shown: string[] = [];
    const { enqueue } = createRunner({ report: vi.fn(), busy: { ...noBusy, show: (s) => shown.push(s) } });
    const a = enqueue(() => later(900, 'a', []));
    const b = enqueue(() => later(900, 'b', []));
    await vi.advanceTimersByTimeAsync(1_800);
    await Promise.all([a, b]);
    expect(shown).toEqual([]);
  });

  it('[UI-92] a job that throws after being slow goes back to idle, and is reported as any failure', async () => {
    const shown: string[] = [];
    const report = vi.fn();
    const { enqueue } = createRunner({ report, busy: { ...noBusy, show: (s) => shown.push(s) } });
    const failed = enqueue(
      () =>
        later(2_000, 'x', []).then(() => {
          throw new Error('boom');
        }),
      'Import',
    );
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await failed).toBeUndefined();
    expect(shown).toEqual(['working', 'idle']);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'Import');
  });

  it('[CMD-47] ADR 177: a job that awaits a nested enqueue waits for itself for good, still working and never reported (ADR 053, decision 3)', async () => {
    const report = vi.fn();
    const shown: string[] = [];
    const { enqueue } = createRunner({ report, busy: { ...noBusy, show: (s) => shown.push(s) } });
    const outer = enqueue(async () => enqueue(() => 'inner'), 'outer');
    const first = Promise.race([outer.then(() => 'settled'), later(600_000, 'still waiting', [])]);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(await first).toBe('still waiting');
    expect(shown).toEqual(['working', 'long']);
    expect(report).not.toHaveBeenCalled();
  });

  it('[CMD-47] post queues a job nobody waits for, in order, and reports its failure the same way', async () => {
    const log: string[] = [];
    const report = vi.fn();
    const { enqueue, post } = createRunner({ report, busy: noBusy });
    post(() => later(20, 'posted', log), 'Show the list');
    post(() => {
      throw new Error('boom');
    }, 'Show the list');
    const after = enqueue(() => later(1, 'after', log));
    await vi.advanceTimersByTimeAsync(30);
    expect(await after).toBe('after');
    expect(log).toEqual(['posted', 'after']);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'Show the list');
  });

  it("ADR 226: the measure's listeners hear each job begin and end in its turn, with its name, a failed one too", async () => {
    const seen: string[] = [];
    const report = vi.fn();
    const measure = jobMeasure({
      now: () => Date.now(),
      hiddenTotalMs: () => 0,
      listeners: [{ begun: () => void seen.push('begins'), ended: ({ name }) => void seen.push(`${name} ends`) }],
    });
    const { enqueue, enqueueOrThrow } = createRunner({ report, busy: noBusy, measure });
    const first = enqueue(() => later(5, 'one', seen), 'First');
    const failed = enqueue(() => {
      throw new Error('boom');
    }, 'Second');
    const third = enqueueOrThrow(() => 3, 'Third');
    await vi.advanceTimersByTimeAsync(10);
    expect([await first, await failed, await third]).toEqual(['one', undefined, 3]);
    expect(seen).toEqual(['begins', 'one', 'First ends', 'begins', 'Second ends', 'begins', 'Third ends']);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'Second');
  });
});

describe('the measure through the runner (ADR 226)', () => {
  it('ADR 186: a job is charged the queries its `after` makes, and a failed job its own (review F4 of d8f2833)', async () => {
    const counts: [string, number][] = [];
    const measure = jobMeasure({
      now: () => Date.now(),
      hiddenTotalMs: () => 0,
      listeners: [{ ended: ({ name, steps }) => void counts.push([name, steps.get(DATABASE_STEP)?.count ?? 0]) }],
    });
    const query = () => measure.timed(DATABASE_STEP, async () => undefined);
    const runner = createRunner({ report: vi.fn(), busy: noBusy, measure, after: query });
    await runner.enqueue(query, 'One');
    await runner.enqueue(async () => {
      await query();
      throw new Error('boom');
    }, 'Failed');
    expect(counts).toEqual([
      ['One', 2],
      ['Failed', 2],
    ]);
  });
});

describe('a command and its follow-up as one job (ADR 053)', () => {
  const words = (e: unknown) => `failed: ${(e as Error).message}`;

  it('[CMD-47] on success: the field is cleared, then after and always run, in that order', async () => {
    const log: string[] = [];
    await commandJob({
      run: async () => void log.push('run'),
      problem: words,
      field: (p) => log.push(`field ${p}`),
      after: () => log.push('after'),
      always: () => log.push('always'),
    })();
    expect(log).toEqual(['run', 'field null', 'after', 'always']);
  });

  it('[CMD-47] [UI-73] on failure with a field: the field gets the words, after is skipped, always still runs', async () => {
    const log: string[] = [];
    await commandJob({
      run: () => Promise.reject(new Error('taken')),
      problem: words,
      field: (p) => log.push(`field ${p}`),
      after: () => log.push('after'),
      always: () => log.push('always'),
    })();
    expect(log).toEqual(['field failed: taken', 'always']);
  });

  it('[CMD-47] [UI-73] a failure with no field to show it is rethrown, for the queue to report', async () => {
    const always = vi.fn();
    await expect(
      commandJob({
        run: async () => {},
        problem: words,
        after: () => {
          throw new Error('reload');
        },
        always,
      })(),
    ).rejects.toThrow('reload');
    expect(always).toHaveBeenCalled();
  });
});

describe("a form's command when storage fails the write (Q72, R-141)", () => {
  it("[UI-73] the error is the queue's (the banner), not the field's", async () => {
    const field = vi.fn();
    const failure = new StorageWriteError({ type: 'UnknownError' });
    await expect(commandJob({ run: () => Promise.reject(failure), problem: () => 'words', field })()).rejects.toBe(
      failure,
    );
    expect(field).not.toHaveBeenCalled();
  });
});

describe('[UI-113] what names a job, which the diagnostic log may show (ADR 232 decision 7)', () => {
  it('[UI-113] a command id or words the code writes itself; free text, such as a title, does not compile', () => {
    const names: string[] = [];
    const post: Runner['post'] = (_job, name) => void names.push(name ?? '');
    const kind = 'view' as 'view' | 'task';
    const title: string = 'Call the dentist';
    post(() => undefined, 'Copy the diagnostics');
    post(() => undefined, `Palette ${kind}`);
    post(() => undefined, 'task.complete');
    // @ts-expect-error a person's text can't name a job
    post(() => undefined, title);
    // @ts-expect-error nor in a template
    post(() => undefined, `Edit ${title}`);
    expect(names).toEqual([
      'Copy the diagnostics',
      'Palette view',
      'task.complete',
      'Call the dentist',
      'Edit Call the dentist',
    ]);
  });
});
