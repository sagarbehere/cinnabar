import { describe, expect, it } from 'vitest';
import { jobCosts, type JobCost } from './job-ceilings';

/** Frames run when `next()` says, as a page draws them. */
function frames() {
  let queued: (() => void)[] = [];
  return { frame: (then: () => void) => void queued.push(then), next: () => { const now = queued; queued = []; now.forEach((f) => f()); } };
}

describe('the per-job ceilings (ADR 186 decision 2)', () => {
  const setup = () => {
    const f = frames();
    const over: [string, JobCost][] = [];
    const costs = jobCosts({ ceilings: { queries: 2, rows: 3 }, frame: f.frame, over: (name, cost) => over.push([name, cost]) });
    return { f, over, costs };
  };

  it('charges a job its queries and the rows drawn until two frames after it, and reports one over either ceiling', async () => {
    const { f, over, costs } = setup();
    await costs.around('Within', async () => { costs.query(); costs.query(); costs.drew(1); });
    costs.drew(2); // drawn after it, before its frames
    f.next();
    f.next();
    expect(over).toEqual([]);
    await costs.around('Queries', async () => { costs.query(); costs.query(); costs.query(); });
    f.next();
    f.next();
    await costs.around('Rows', async () => undefined);
    f.next();
    costs.drew(4); // in its second frame's turn: still its
    f.next();
    expect(over).toEqual([['Queries', { queries: 3, rows: 0 }], ['Rows', { queries: 0, rows: 4 }]]);
  });

  it('charges the queries until the job ends, and a failed job too', async () => {
    const { f, over, costs } = setup();
    await expect(costs.around('Failed', async () => { costs.query(); costs.query(); costs.query(); throw new Error('boom'); })).rejects.toThrow('boom');
    costs.query(); // after it: not its
    f.next();
    f.next();
    expect(over).toEqual([['Failed', { queries: 3, rows: 0 }]]);
  });
});
