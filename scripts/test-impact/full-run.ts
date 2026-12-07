// R-165: the full run's rules (`npm run verify:commit`), out of its entry point, which only wires them:
// when it reinstalls, the environment of its steps, and what it reports after (flaky tests, ADR 048).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, openSync, readFileSync, rmSync } from 'node:fs';
import { REPORT_DAYS } from '../lib/stats';
import { flakyTests, hadFastRun, notStartedNote } from './analysis';
import { testKey, type RunRecord, type TestResult } from './runlog';
import { WEBKIT_TRACE_ENV } from './trace-env';
import { BROWSER_STEPS } from './browsers';
import { STRICT_STORIES_ENV } from './strict-snapshots';
import { fullRunTimeoutFactor, LOAD_ENV } from '../lib/load-limits';
import { judgedByLoad, verdictPassed, type LoadJudgeDeps, type LoadVerdict } from './load-judge';

/** The full run's own servers' ports (the app, the stories), beside `verify:fast`'s, so both can run at once. */
export const FULL_RUN_PORTS = { e2e: 1520, visual: 4667 } as const;

/** [ADR 162] The lockfiles one root install installs from: the root's, and `infra/relay`'s (the root's `postinstall`). */
export const INSTALL_LOCKFILES = ['package-lock.json', 'infra/relay/package-lock.json'] as const;

/** What the install stamp holds: one hash over every lockfile's text, in `INSTALL_LOCKFILES`' order. */
export const lockHash = (texts: readonly (string | Buffer)[]): string =>
  texts.reduce((h, t) => h.update(t), createHash('sha256')).digest('hex');

/** Whether the checkout's dependencies need installing: a lockfile changed since the last install's stamp. */
export const installNeeded = (stamp: string | null, hash: string): boolean => stamp !== hash;

/** [ADR 067] Which of the steps that need a browser this run has: the browsers it launches first. */
export const browserNeeds = (steps: readonly string[]): { e2e: boolean; visual: boolean } => ({
  e2e: steps.includes('e2e') || steps.includes('perf:browser'),
  visual: steps.includes('visual'),
});

/**
 * The environment the full run adds to every step: the end-to-end tests against the built app (`E2E_BUILT`), a trace
 * of every WebKit test when they run (ADR 078), the stories compared strictly when the snapshots run (`strict`: those
 * rendering a component changed since the last passing run, ADR 103, ADR 205), its own ports, where the reports go, and
 * the factor that stretches the tests' timeouts (ADR 217).
 */
export function fullRunEnv(
  r: {
    steps: readonly string[];
    e2eJson: string;
    visualJson: string;
    strict?: readonly string[];
  },
  env: Record<string, string | undefined> = process.env,
): Record<string, string> {
  return {
    E2E_BUILT: '1',
    // ADR 217: a wait in a correctness test only catches a hang, so the full run stretches every timeout.
    [LOAD_ENV.timeoutFactor]: String(fullRunTimeoutFactor(env)),
    ...(r.steps.includes('visual') && r.strict?.length ? { [STRICT_STORIES_ENV]: r.strict.join(',') } : {}),
    ...(r.steps.includes('e2e') ? { [WEBKIT_TRACE_ENV]: '1' } : {}),
    E2E_PORT: String(FULL_RUN_PORTS.e2e),
    VISUAL_PORT: String(FULL_RUN_PORTS.visual),
    E2E_JSON: r.e2eJson,
    VISUAL_JSON: r.visualJson,
  };
}

/**
 * [ADR 042, ADR 048 (Q35)] What the run says after it is logged, without its `verify:commit: ` prefix: tests left out as
 * never started, a commit no `verify:fast` tested, and flaky tests: those that needed their retry here, and those that
 * failed here and have passed on the same code before. `runs` are the runs logged before `record`.
 */
export function fullRunReport(
  record: RunRecord,
  visualResults: readonly TestResult[],
  runs: readonly RunRecord[],
  now: Date,
): string[] {
  const lines: string[] = [];
  const notStarted = notStartedNote(record.results);
  if (notStarted) lines.push(notStarted);
  if (!hadFastRun(record, runs)) lines.push('no `verify:fast` run tested this commit’s code');
  for (const s of record.skipped ?? [])
    lines.push(`SKIPPED on this machine: ${s} (ADR 205: a deploy doesn't count this run)`);
  for (const r of [...record.results, ...visualResults].filter((x) => x.status === 'flaky'))
    lines.push(`FLAKY: ${r.id} (${r.project}) “${r.title}” failed, then passed on its retry.`);
  const failed = new Set(record.results.filter((r) => r.status === 'failed').map(testKey));
  for (const f of flakyTests([...runs, record], now)) {
    if (failed.has(testKey(f)))
      lines.push(
        `FLAKY: ${f.id} (${f.project}) “${f.title}” has failed and passed on the same code (${f.failures}× in ${REPORT_DAYS} days).`,
      );
  }
  return lines;
}

/** One step as the full run ran it: its name, how long it took (s) and whether it passed. */
export interface TimedStep {
  name: string;
  seconds: number;
  ok: boolean;
  /** For a performance budget's step, how the machine's load judged it (ADR 217). */
  verdict?: LoadVerdict;
}

/**
 * R-191, R-314: runs one step (`npm run <step>`, or `command`) in `cwd` with `env`, its output in its own `file`, timed.
 * A process that fails to start may report both 'error' and 'close': it gives one result, failed, with why in its file.
 */
export const runStep = (
  step: string,
  o: { cwd: string; env: NodeJS.ProcessEnv; file: string; command?: readonly [string, readonly string[]] },
): Promise<TimedStep> =>
  new Promise((done) => {
    const at = Date.now();
    const fd = openSync(o.file, 'w');
    let finished = false;
    const finish = (ok: boolean, problem = '') => {
      if (finished) return;
      finished = true;
      closeSync(fd);
      if (problem) appendFileSync(o.file, `\nverify:commit: ${step} didn't start: ${problem}\n`);
      done({ name: step, seconds: Math.round((Date.now() - at) / 1000), ok });
    };
    if (halted) return finish(false, 'the full run was stopped before it (ADR 252)');
    const [command, args] = o.command ?? ['npm', ['run', step]];
    // ADR 252 decision 3: a process group of its own, so stopping it stops its browsers and workers too
    const child = spawn(command, [...args], { cwd: o.cwd, stdio: ['ignore', fd, fd], env: o.env, detached: true });
    if (child.pid !== undefined) runningGroups.add(child.pid);
    child
      .on('error', (e) => finish(false, e.message))
      .on('close', (code) => {
        if (child.pid !== undefined) runningGroups.delete(child.pid);
        finish(code === 0);
      });
  });

/** ADR 252: the process groups of the steps running now, each led by its step's process. */
const runningGroups = new Set<number>();
/** ADR 252 decision 3: once the full run is stopped, no step starts (a later stage, a judged step's retry). */
let halted = false;

/** ADR 252 decision 3: stops the running steps and keeps any other from starting. Returns how many it stopped. */
export function haltSteps(signal: NodeJS.Signals = 'SIGTERM'): number {
  halted = true;
  return stopRunningSteps(signal);
}

/** ADR 252 decision 4: how long a stopped full run waits for its steps to end before it exits, killing what is left. */
const STOP_GRACE_MS = 5_000;

/**
 * ADR 252 decisions 3 and 4: what the full run does on a signal (Ctrl-C, a hang-up, a stop): the first halts the steps
 * (`SIGTERM`, none started after) and exits after a grace; another exits at once. `exit` runs the process's exit
 * handlers, which kill what is left (`stopRunningSteps('SIGKILL')`), so a step that ignores `SIGTERM` still ends.
 */
export function onStopSignal(exit: () => void, graceMs = STOP_GRACE_MS): () => void {
  let stopping = false;
  return () => {
    if (stopping) return exit();
    stopping = true;
    haltSteps('SIGTERM');
    setTimeout(exit, graceMs).unref();
  };
}

/**
 * ADR 252 decisions 3 and 4: stops every running step's whole process group (its browsers and workers with it), as when
 * free memory runs low or the full run itself is stopped. Returns how many it stopped. A group already gone is skipped.
 */
export function stopRunningSteps(signal: NodeJS.Signals = 'SIGTERM'): number {
  let stopped = 0;
  for (const leader of runningGroups) {
    try {
      process.kill(-leader, signal);
      stopped++;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; // ESRCH: it ended meanwhile
    }
  }
  return stopped;
}

type Command = readonly [string, readonly string[]];

/** [ADR 217] What a budget's step adds for its retry: a Playwright step runs only the tests that failed. */
export const retryOf = (step: string): string[] => (BROWSER_STEPS.includes(step) ? ['--', '--last-failed'] : []);

/**
 * [ADR 217] A performance budget's step, judged by the machine's load: a failure under load runs again once the machine
 * is quiet, the retry's output added to the step's file after the first try's. Its time is both tries', not the wait.
 */
export async function runJudgedStep(
  step: string,
  o: { cwd: string; env: NodeJS.ProcessEnv; file: string; commands?: { first: Command; retry: Command } },
  judge: LoadJudgeDeps,
): Promise<TimedStep> {
  const commands = o.commands ?? { first: ['npm', ['run', step]], retry: ['npm', ['run', step, ...retryOf(step)]] };
  let seconds = 0;
  const verdict = await judgedByLoad(async (retry) => {
    const file = retry ? `${o.file}.retry` : o.file;
    const tried = await runStep(step, { ...o, file, command: retry ? commands.retry : commands.first });
    seconds += tried.seconds;
    if (retry) {
      appendFileSync(o.file, `\nverify:commit: ${step} run again on a quiet machine:\n${readFileSync(file, 'utf8')}`);
      rmSync(file);
    }
    return tried.ok;
  }, judge);
  return { name: step, seconds, ok: verdictPassed(verdict), verdict };
}

/** R-314: a stage's steps' files, each added to `log` under its heading in the plan's order, then removed, so steps side by side never interleave there. */
export function mergeStepLogs(log: string, stage: readonly TimedStep[], fileOf: (step: string) => string): void {
  for (const s of stage) {
    appendFileSync(
      log,
      `\n===== ${s.name} (${s.seconds} s, ${s.ok ? 'passed' : 'failed'}) =====\n${readFileSync(fileOf(s.name), 'utf8')}`,
    );
    rmSync(fileOf(s.name));
  }
}

/**
 * Runs a plan (`Stages`): each stage once the one before has ended, its lanes side by side, a lane's steps one after
 * another. Every step runs even when an earlier one failed, so every result is known (ADR 048). `after` is called once
 * per stage with its steps in the plan's order (the full run's log, written stage by stage so lanes never interleave);
 * the result is every step in that order.
 */
export async function runStages(
  stages: readonly (readonly (readonly string[])[])[],
  run: (step: string) => Promise<TimedStep>,
  after: (stage: TimedStep[]) => void = () => {},
): Promise<TimedStep[]> {
  const all: TimedStep[] = [];
  for (const stage of stages) {
    const lanes = await Promise.all(
      stage.map(async (lane) => {
        const done: TimedStep[] = [];
        for (const step of lane) done.push(await run(step));
        return done;
      }),
    );
    after(lanes.flat());
    all.push(...lanes.flat());
  }
  return all;
}
