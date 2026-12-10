import { describe, expect, it } from 'vitest';
import { jobCosts, QUERIES_GROW_WITH_INPUT, type JobCost } from './job-ceilings';
import { DATABASE_STEP, jobMeasure } from './job-measure';

/** Frames run when `next()` says, as a page draws them. */
function frames() {
  let queued: (() => void)[] = [];
  return {
    frame: (then: () => void) => void queued.push(then),
    next: () => {
      const now = queued;
      queued = [];
      now.forEach((f) => f());
    },
  };
}

describe('the per-job ceilings (ADR 186 decision 2)', () => {
  const setup = () => {
    const f = frames();
    const over: [string, JobCost][] = [];
    const costs = jobCosts({
      ceilings: { queries: 2, rows: 3 },
      frame: f.frame,
      over: (name, cost) => over.push([name, cost]),
    });
    const measure = jobMeasure({ now: () => 0, listeners: [costs.listener], hiddenTotalMs: () => 0 });
    /** A job as the runner runs it: the measure's begin and end around it, a failure the job's. */
    const around = async (name: string, job: () => Promise<void>) => {
      measure.begin();
      try {
        await job();
      } finally {
        measure.end(name, false);
      }
    };
    const query = () => measure.timed(DATABASE_STEP, async () => undefined);
    return { f, over, costs: { ...costs, around, query } };
  };

  it('charges a job its queries and the rows drawn until two frames after it, and reports one over either ceiling', async () => {
    const { f, over, costs } = setup();
    await costs.around('Within', async () => {
      await costs.query();
      await costs.query();
      costs.drew(1);
    });
    costs.drew(2); // drawn after it, before its frames
    f.next();
    f.next();
    expect(over).toEqual([]);
    await costs.around('Queries', async () => {
      await costs.query();
      await costs.query();
      await costs.query();
    });
    f.next();
    f.next();
    await costs.around('Rows', async () => undefined);
    f.next();
    costs.drew(4); // in its second frame's turn: still its
    f.next();
    expect(over).toEqual([
      ['Queries', { queries: 3, rows: 0 }],
      ['Rows', { queries: 0, rows: 4 }],
    ]);
  });

  it('charges each drawn row to one job: a job’s rows end where the next job begins, before its two frames', async () => {
    const { f, over, costs } = setup();
    await costs.around('First', async () => costs.drew(2));
    // keys faster than two frames: the next job begins while the first still waits for its frames
    await costs.around('Second', async () => costs.drew(2));
    costs.drew(2); // after the second, within its frames: the second's alone
    f.next();
    f.next();
    expect(over).toEqual([['Second', { queries: 0, rows: 4 }]]);
  });

  it('an import’s queries, which grow with its file, go unjudged; its rows are still judged (ADR 186, a reasoned exception)', async () => {
    const { f, over, costs } = setup();
    expect(Object.keys(QUERIES_GROW_WITH_INPUT)).toEqual(['data.import']);
    await costs.around('data.import', async () => {
      for (let i = 0; i < 9; i++) await costs.query();
    });
    f.next();
    f.next();
    expect(over).toEqual([]);
    await costs.around('data.import', async () => undefined);
    costs.drew(4);
    f.next();
    f.next();
    expect(over).toEqual([['data.import', { queries: 0, rows: 4 }]]);
    await costs.around('constructor', async () => {
      for (let i = 0; i < 3; i++) await costs.query();
    }); // a name an object inherits is no exception
    f.next();
    f.next();
    expect(over.at(-1)).toEqual(['constructor', { queries: 3, rows: 0 }]);
  });

  it('charges the queries until the job ends, and a failed job too', async () => {
    const { f, over, costs } = setup();
    await expect(
      costs.around('Failed', async () => {
        await costs.query();
        await costs.query();
        await costs.query();
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await costs.query(); // after it: not its
    f.next();
    f.next();
    expect(over).toEqual([['Failed', { queries: 3, rows: 0 }]]);
  });
});
