// R-165: the full run's rules (`npm run verify:commit`), out of its entry point, which only wires them:
// when it reinstalls, the environment of its steps, what becomes of the coverage it recorded, and what it
// reports after (escapes, ADR 042; flaky tests, ADR 048).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, openSync, readFileSync, rmSync } from 'node:fs';
import { REPORT_DAYS } from '../lib/stats';
import { checkEscapes, flakyTests, notStartedNote } from './analysis';
import { testKey, type RunRecord, type TestResult } from './runlog';
import { WEBKIT_TRACE_ENV } from './trace-env';

/** The full run's own servers' ports (the app, the stories), beside `verify:fast`'s, so both can run at once. */
export const FULL_RUN_PORTS = { e2e: 1520, visual: 4667 } as const;

/** [ADR 162] The lockfiles one root install installs from: the root's, and `infra/relay`'s (the root's `postinstall`). */
export const INSTALL_LOCKFILES = ['package-lock.json', 'infra/relay/package-lock.json'] as const;

/** What the install stamp holds: one hash over every lockfile's text, in `INSTALL_LOCKFILES`' order. */
export const lockHash = (texts: readonly (string | Buffer)[]): string => texts.reduce((h, t) => h.update(t), createHash('sha256')).digest('hex');

/** Whether the checkout's dependencies need installing: a lockfile changed since the last install's stamp. */
export const installNeeded = (stamp: string | null, hash: string): boolean => stamp !== hash;

/** [ADR 067] Which of the steps that need a browser this run has: the browsers it launches first. */
export const browserNeeds = (steps: readonly string[]): { e2e: boolean; visual: boolean } => ({ e2e: steps.includes('e2e') || steps.includes('perf:browser'), visual: steps.includes('visual') });

/**
 * The environment the full run adds to every step: the end-to-end tests against the built app (`E2E_BUILT`), the
 * coverage recorded when the plan says so (ADR 048), a trace of every WebKit test when they run (ADR 078), its own
 * ports, and where the reports go.
 */
export function fullRunEnv(r: { steps: readonly string[]; recordCoverage: boolean; e2eJson: string; visualJson: string }): Record<string, string> {
  return {
    E2E_BUILT: '1',
    ...(r.recordCoverage ? { TEST_IMPACT_RECORD: '1' } : {}),
    ...(r.steps.includes('e2e') ? { [WEBKIT_TRACE_ENV]: '1' } : {}),
    E2E_PORT: String(FULL_RUN_PORTS.e2e),
    VISUAL_PORT: String(FULL_RUN_PORTS.visual),
    E2E_JSON: r.e2eJson,
    VISUAL_JSON: r.visualJson,
  };
}

/**
 * [ADR 048] What becomes of the coverage the run recorded: a failed end-to-end step's stops at the failure (or is a
 * flaky run's), and none was recorded without browsers, so the old map stays; otherwise the new one replaces it.
 */
export function mapDecision(r: { failedSteps: readonly string[]; browsersFailed: boolean; recordCoverage: boolean }): 'discard' | 'promote' | 'none' {
  if (r.failedSteps.includes('e2e') || r.browsersFailed) return 'discard';
  return r.recordCoverage ? 'promote' : 'none';
}

/**
 * [ADR 042, ADR 048 (Q35)] What the run says after it is logged, without its `verify:commit: ` prefix: tests left out as
 * never started, escapes (a failure `verify:fast` didn't choose), failures only WebKit saw, and flaky tests: those
 * that needed their retry here, and those that failed here and have passed on the same code before. `runs` are the
 * runs logged before `record`.
 */
export function fullRunReport(record: RunRecord, visualResults: readonly TestResult[], runs: readonly RunRecord[], now: Date): string[] {
  const lines: string[] = [];
  const notStarted = notStartedNote(record.results);
  if (notStarted) lines.push(notStarted);
  const esc = checkEscapes(record, runs);
  if (esc.noFastRun) lines.push('no `verify:fast` run tested this commit’s code');
  for (const e of esc.escapes) lines.push(`ESCAPE: ${e.id} (${e.project}) “${e.title}” failed but verify:fast didn’t choose it. Fix the chooser (scripts/test-impact/choose.ts) and add a test for it.`);
  if (esc.visual) lines.push('ESCAPE: the snapshots failed, but verify:fast didn’t run them. Fix storiesCanSee (scripts/lib/paths.ts) or the chooser, and add a test for it.');
  for (const e of esc.webkitOnly) lines.push(`WebKit only: ${e.id} “${e.title}” failed in WebKit, which verify:fast doesn’t run.`);
  for (const r of [...record.results, ...visualResults].filter((x) => x.status === 'flaky')) lines.push(`FLAKY: ${r.id} (${r.project}) “${r.title}” failed, then passed on its retry.`);
  const failed = new Set(record.results.filter((r) => r.status === 'failed').map(testKey));
  for (const f of flakyTests([...runs, record], now)) {
    if (failed.has(testKey(f))) lines.push(`FLAKY: ${f.id} (${f.project}) “${f.title}” has failed and passed on the same code (${f.failures}× in ${REPORT_DAYS} days).`);
  }
  return lines;
}

/** One step as the full run ran it: its name, how long it took (s) and whether it passed. */
export interface TimedStep {
  name: string;
  seconds: number;
  ok: boolean;
}

/**
 * R-191, R-314: runs one step (`npm run <step>`, or `command`) in `cwd` with `env`, its output in its own `file`, timed.
 * A process that fails to start may report both 'error' and 'close': it gives one result, failed, with why in its file.
 */
export const runStep = (step: string, o: { cwd: string; env: NodeJS.ProcessEnv; file: string; command?: readonly [string, readonly string[]] }): Promise<TimedStep> => new Promise((done) => {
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
  const [command, args] = o.command ?? ['npm', ['run', step]];
  spawn(command, [...args], { cwd: o.cwd, stdio: ['ignore', fd, fd], env: o.env }).on('error', (e) => finish(false, e.message)).on('close', (code) => finish(code === 0));
});

/** R-314: a stage's steps' files, each added to `log` under its heading in the plan's order, then removed, so steps side by side never interleave there. */
export function mergeStepLogs(log: string, stage: readonly TimedStep[], fileOf: (step: string) => string): void {
  for (const s of stage) {
    appendFileSync(log, `\n===== ${s.name} (${s.seconds} s, ${s.ok ? 'passed' : 'failed'}) =====\n${readFileSync(fileOf(s.name), 'utf8')}`);
    rmSync(fileOf(s.name));
  }
}

/**
 * Runs a plan (`Stages`): each stage once the one before has ended, its lanes side by side, a lane's steps one after
 * another. Every step runs even when an earlier one failed, so every result is known (ADR 048). `after` is called once
 * per stage with its steps in the plan's order (the full run's log, written stage by stage so lanes never interleave);
 * the result is every step in that order.
 */
export async function runStages(stages: readonly (readonly (readonly string[])[])[], run: (step: string) => Promise<TimedStep>, after: (stage: TimedStep[]) => void = () => {}): Promise<TimedStep[]> {
  const all: TimedStep[] = [];
  for (const stage of stages) {
    const lanes = await Promise.all(stage.map(async (lane) => {
      const done: TimedStep[] = [];
      for (const step of lane) done.push(await run(step));
      return done;
    }));
    after(lanes.flat());
    all.push(...lanes.flat());
  }
  return all;
}
