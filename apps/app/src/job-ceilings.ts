// ADR 186 decision 2: the most a queued job may cost, and what each job costs. Dev builds wire it (`jobCeilings`,
// `dev.ts`); the end-to-end fixture fails a test on a job over either ceiling, as on a storage fault.
import type { AroundJob } from './runner';

/**
 * The most a queued job may cost, the same at any list size (D92): the storage queries it makes, and the rows drawn
 * from its start until two frames after it ends. Measured over the end-to-end suite on 2026-11-01: at most 49 queries
 * (a refresh after a change) and 60 rows (the same), at 40 tasks and at 2,000 alike; half again, for room. A job that
 * queries once per task passes 75 at the fixture's 40 tasks, and one that draws the whole list passes 90 at 2,000.
 */
export const JOB_CEILINGS = { queries: 75, rows: 90 } as const;

/**
 * ADR 186 (its consequences: an import gets a reasoned exception where it is queued): the jobs whose queries grow with what
 * they are given, by name, each with its reason. Their queries go unjudged; the rows drawn after them still are.
 */
export const QUERIES_GROW_WITH_INPUT: Readonly<Record<string, string>> = {
  'data.import':
    'reads what is stored of the file’s tasks, tags and values in chunks of 500 ids (B-85): about 57 queries for 10,000 tasks, before its refresh',
};

export interface JobCost {
  queries: number;
  rows: number;
}

/**
 * Counts each job's cost: `query()` once per storage query, `drew(n)` for rows drawn; `around` charges a job what was
 * counted from its start (the rows until two `frame`s after it ends, as they are drawn after it), and calls `over`
 * with a job that cost more than `ceilings`. Work outside the queue meanwhile is charged to the job: the ceilings
 * have room for it.
 */
export function jobCosts(o: {
  ceilings: JobCost;
  frame: (then: () => void) => void;
  over: (name: string, cost: JobCost) => void;
}): {
  query: () => void;
  drew: (rows: number) => void;
  around: AroundJob;
} {
  let queries = 0;
  let rows = 0;
  const around: AroundJob = async (name, job) => {
    const from = { queries, rows };
    try {
      return await job();
    } finally {
      const made = queries - from.queries;
      o.frame(() =>
        o.frame(() => {
          const cost = { queries: made, rows: rows - from.rows };
          if (
            (cost.queries > o.ceilings.queries && !Object.hasOwn(QUERIES_GROW_WITH_INPUT, name)) ||
            cost.rows > o.ceilings.rows
          )
            o.over(name, cost);
        }),
      );
    }
  };
  return { query: () => void (queries += 1), drew: (n) => void (rows += n), around };
}
