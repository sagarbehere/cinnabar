/**
 * ADR 217: a performance budget counts only when measured on a quiet machine. A run that fails while the load was above
 * the busy line waits for the machine to go quiet and runs again, once; what it reports depends on the load during each
 * try, never on a person rerunning it.
 */
import { loadavg } from 'node:os';
import { busyLoad, quietWaitMs } from '../lib/load-limits';

/** How often the load is read. */
const LOAD_POLL_MS = 15_000;

/** How a judged run ended. `load` is the highest 1-minute load average seen during the try that decided it. */
export type LoadVerdict =
  | { kind: 'passed' }
  | { kind: 'failed'; load: number }
  | { kind: 'passed-on-retry'; load: number }
  | { kind: 'unmeasured'; load: number };

export interface LoadJudgeDeps {
  /** The 1-minute load average now. */
  load: () => number;
  /** The load above which the machine counts as busy (`busyLoad`). */
  busy: number;
  /** How long to wait for a quiet machine (`quietWaitMs`). */
  waitMs: number;
  /** How often the load is read, during a try and while waiting. */
  pollMs: number;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Called once the machine is quiet, before the retry, with the load the first try saw. */
  onRetry?: (load: number) => void;
}

/** Runs `attempt` while reading the load every `pollMs`; the highest reading, the ones at its start and end included. */
async function tryAt(
  attempt: (retry: boolean) => Promise<boolean>,
  retry: boolean,
  d: LoadJudgeDeps,
): Promise<{ ok: boolean; load: number }> {
  let peak = d.load();
  let running = true;
  const watch = (async () => {
    while (running) {
      await d.sleep(d.pollMs);
      peak = Math.max(peak, d.load());
    }
  })();
  const ok = await attempt(retry);
  running = false;
  await watch;
  return { ok, load: Math.max(peak, d.load()) };
}

/** Waits until the load is at or under the busy line, or `waitMs` has passed; whether it went quiet. */
async function quiet(d: LoadJudgeDeps): Promise<boolean> {
  const until = d.now() + d.waitMs;
  for (;;) {
    if (d.load() <= d.busy) return true;
    if (d.now() >= until) return false;
    await d.sleep(d.pollMs);
  }
}

/**
 * Runs `attempt` (given whether it is the retry) and judges it by the load. A pass is a pass at any load. A failure on a
 * quiet machine is a failure. A failure under load is retried once the machine is quiet; if it never goes quiet within
 * the wait, or the retry fails under load again, the budget is unmeasured.
 */
export async function judgedByLoad(
  attempt: (retry: boolean) => Promise<boolean>,
  d: LoadJudgeDeps,
): Promise<LoadVerdict> {
  const first = await tryAt(attempt, false, d);
  if (first.ok) return { kind: 'passed' };
  if (first.load <= d.busy) return { kind: 'failed', load: first.load };
  if (!(await quiet(d))) return { kind: 'unmeasured', load: first.load };
  d.onRetry?.(first.load);
  const second = await tryAt(attempt, true, d);
  if (second.ok) return { kind: 'passed-on-retry', load: first.load };
  return second.load <= d.busy ? { kind: 'failed', load: second.load } : { kind: 'unmeasured', load: second.load };
}

/** Whether a verdict lets the run pass. */
export const verdictPassed = (v: LoadVerdict): boolean => v.kind === 'passed' || v.kind === 'passed-on-retry';

/** What marks a step's name as unmeasured among a run's failures, which `test:report` looks for. */
const UNMEASURED_MARK = '(unmeasured';

/** How a step judged by the load is named among a run's failures: `<step> (unmeasured, load 23)` when it never ran quiet. */
export const judgedStepName = (step: string, v: LoadVerdict): string =>
  v.kind === 'unmeasured' ? `${step} ${UNMEASURED_MARK}, load ${v.load.toFixed(0)})` : step;

/** Whether a failed step's name, as a run logged it, is a budget left unmeasured. */
export const isUnmeasured = (failedStep: string): boolean => failedStep.includes(UNMEASURED_MARK);

/** A judged command's exit code: 0 when it passed, 1 when it failed on a quiet machine, 2 when left unmeasured. */
export const exitCodeOf = (v: LoadVerdict): number => (verdictPassed(v) ? 0 : v.kind === 'unmeasured' ? 2 : 1);

/** One line saying what the judging did, or null when the first try passed. */
export function verdictNote(step: string, v: LoadVerdict, busy: number): string | null {
  const load = (n: number) => n.toFixed(1);
  switch (v.kind) {
    case 'passed':
      return null;
    case 'passed-on-retry':
      return `${step} failed at a load of ${load(v.load)} (busy above ${load(busy)}) and passed when retried on a quiet machine`;
    case 'failed':
      return `${step} failed at a load of ${load(v.load)}, at or under the busy line of ${load(busy)}: a real failure`;
    case 'unmeasured':
      return `${step} UNMEASURED: it failed at a load of ${load(v.load)} (busy above ${load(busy)}) and the machine never ran quiet; measure it again before a deploy or the session's end`;
  }
}

/** The judge's dependencies on this machine: its load average, its clock, and the settings from `load-limits.ts`. */
export const machineJudge = (onRetry?: (load: number) => void): LoadJudgeDeps => ({
  load: () => loadavg()[0] ?? 0,
  busy: busyLoad(),
  waitMs: quietWaitMs(),
  pollMs: LOAD_POLL_MS,
  sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  now: () => Date.now(),
  ...(onRetry ? { onRetry } : {}),
});

/** A command's arguments for its retry: Playwright runs only the tests that failed (`--last-failed`); anything else runs whole. */
export const retryArgs = (args: readonly string[]): string[] =>
  args[0] === 'playwright' ? [...args, '--last-failed'] : [...args];
