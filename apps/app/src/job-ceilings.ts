// ADR 186 decision 2: the most a queued job may cost, and what each job costs. Dev builds wire it (`jobCeilings`,
// `dev.ts`); the end-to-end fixture fails a test on a job over either ceiling, as on a storage fault.
import type { CommandId } from '@cinnabar/core';
import { JUDGED_AFTER_FRAMES } from './fault-log';
import { DATABASE_STEP, type JobListener } from './job-measure';

/**
 * The most a queued job may cost, the same at any list size (D92): the storage queries it makes, and the rows drawn
 * from its start until two frames after it ends (or the next job begins). Measured over the end-to-end suite on
 * 2026-11-01: at most 49 queries (a refresh after a change) and 60 rows (the same), at 40 tasks and at 2,000 alike;
 * half again, for room. A job that queries once per task passes 75 at the fixture's 40 tasks, and one that draws the
 * whole list passes 90 at 2,000.
 */
export const JOB_CEILINGS = { queries: 75, rows: 90 } as const;

/**
 * ADR 186 (its consequences: an import gets a reasoned exception where it is queued): the jobs whose queries grow with what
 * they are given, by name, each with its reason. Their queries go unjudged; the rows drawn after them still are.
 */
export const QUERIES_GROW_WITH_INPUT: Readonly<Partial<Record<CommandId, string>>> = {
  'data.import':
    'reads what is stored of the file’s tasks, tags and values in chunks of 500 ids (B-85): about 57 queries for 10,000 tasks, before its refresh',
};

export interface JobCost {
  queries: number;
  rows: number;
}

/**
 * Judges each job's cost, a listener on the measure (ADR 226): its database queries as the measure counted them
 * (`DATABASE_STEP`), and the rows drawn (`drew(n)`) from its start until two `frame`s after it ends, as they are drawn
 * after it, or until the next job begins if that is sooner (ADR 186's amendment of 2026-12-10): keys pressed faster
 * than two frames would otherwise charge each job the rows the next ones drew too, so each drawn row is charged to one
 * job, and a whole list drawn at once still lands in one. `over` hears a job that cost more than `ceilings`. The app's
 * work outside the queue meanwhile is charged to the job: the ceilings have room for it. An end-to-end test's own reads
 * are not: they go through `window.__reads`, the storage as opened (`dev.ts`).
 */
export function jobCosts(o: {
  ceilings: JobCost;
  frame: (then: () => void) => void;
  over: (name: string, cost: JobCost) => void;
}): { drew: (rows: number) => void; listener: JobListener } {
  let rows = 0;
  let from = 0;
  /** Ends the rows of the job last ended, if it still waits for its frames: its count of rows drawn, at its end. */
  let closeLast = (): number => rows;
  const listener: JobListener = {
    begun: () => {
      closeLast();
      from = rows;
    },
    ended: ({ name, steps }) => {
      const queries = steps.get(DATABASE_STEP)?.count ?? 0;
      const start = from;
      let end: number | undefined;
      const close = (): number => (end ??= rows);
      closeLast = close;
      const judge = () => {
        const cost = { queries, rows: close() - start };
        if (
          (cost.queries > o.ceilings.queries && !Object.hasOwn(QUERIES_GROW_WITH_INPUT, name)) ||
          cost.rows > o.ceilings.rows
        )
          o.over(name, cost);
      };
      const after = (frames: number): void => (frames === 0 ? judge() : o.frame(() => after(frames - 1)));
      after(JUDGED_AFTER_FRAMES);
    },
  };
  return { drew: (n) => void (rows += n), listener };
}
