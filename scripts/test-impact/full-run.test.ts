import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testDir } from '../../tests/setup/test-dir';
import { browserNeeds, FULL_RUN_PORTS, fullRunEnv, fullRunReport, INSTALL_LOCKFILES, installNeeded, lockHash, mapDecision, mergeStepLogs, runStages, runStep, type TimedStep } from './full-run';
import type { RunRecord, TestResult } from './runlog';
import { WEBKIT_TRACE_ENV } from './trace-env';
import { DEFAULT_PORTS } from '../../tests/e2e/support/server';

const res = (id: string, status: TestResult['status'], project = 'chromium'): TestResult => ({ id, title: id, project, status, duration: 1000 });
const run = (r: Partial<RunRecord>): RunRecord =>
  ({ at: '2026-10-01T10:00:00Z', machine: 'mac', tier: 'full', tree: 't1', commit: 'c1', seconds: 60, results: [], failedSteps: [], ...r });
const now = new Date('2026-10-01T11:00:00Z');

describe('the full run’s rules (R-165)', () => {
  it('reinstalls only when a lockfile changed since the last install, or none is stamped: the root’s and infra/relay’s (ADR 162)', () => {
    expect([installNeeded(null, 'h1'), installNeeded('h0', 'h1'), installNeeded('h1', 'h1')]).toEqual([true, true, false]);
    expect(INSTALL_LOCKFILES).toEqual(['package-lock.json', 'infra/relay/package-lock.json']);
    const before = lockHash(['root lock', 'relay lock']);
    expect(lockHash(['root lock', 'relay lock'])).toBe(before);
    expect(lockHash(['root lock', 'relay lock, upgraded'])).not.toBe(before); // the relay's alone changing reinstalls
  });

  it('[ADR 067] launches the browsers of the steps it has: none for a docs run', () => {
    expect(browserNeeds(['verify:quick', 'e2e', 'visual'])).toEqual({ e2e: true, visual: true });
    expect(browserNeeds(['docs:check', 'spec:check', 'test', 'arch:spec'])).toEqual({ e2e: false, visual: false });
    expect(browserNeeds(['verify:quick', 'test:perf', 'perf:browser'])).toEqual({ e2e: true, visual: false }); // ADR 178: the benchmark needs both browsers
    expect(browserNeeds(['verify:quick', 'test:perf'])).toEqual({ e2e: false, visual: false });
  });

  it('its steps’ environment: the built app, its own ports, the reports; coverage and WebKit traces only when they apply', () => {
    const files = { e2eJson: '/v/e2e.json', visualJson: '/v/visual.json' };
    expect(fullRunEnv({ steps: ['verify:quick', 'e2e', 'visual'], recordCoverage: true, ...files })).toEqual({
      E2E_BUILT: '1', TEST_IMPACT_RECORD: '1', [WEBKIT_TRACE_ENV]: '1', E2E_PORT: '1520', VISUAL_PORT: '4667', E2E_JSON: '/v/e2e.json', VISUAL_JSON: '/v/visual.json',
    });
    const docs = fullRunEnv({ steps: ['docs:check', 'test'], recordCoverage: false, ...files });
    expect([docs.TEST_IMPACT_RECORD, docs[WEBKIT_TRACE_ENV]]).toEqual([undefined, undefined]);
    // verify:fast's servers are on the defaults (and offline.spec.ts's on the e2e port + 20): the two runs never share one.
    const fast = [DEFAULT_PORTS.e2e, DEFAULT_PORTS.e2e + 20, DEFAULT_PORTS.visual];
    for (const p of [FULL_RUN_PORTS.e2e, FULL_RUN_PORTS.e2e + 20, FULL_RUN_PORTS.visual]) expect(fast, String(p)).not.toContain(p);
  });

  it('[ADR 048] the coverage map: a failed end-to-end step or no browsers keeps the old one; otherwise a recorded one replaces it', () => {
    expect(mapDecision({ failedSteps: ['e2e'], browsersFailed: false, recordCoverage: true })).toBe('discard');
    expect(mapDecision({ failedSteps: [], browsersFailed: true, recordCoverage: true })).toBe('discard');
    expect(mapDecision({ failedSteps: ['visual'], browsersFailed: false, recordCoverage: true })).toBe('promote');
    expect(mapDecision({ failedSteps: [], browsersFailed: false, recordCoverage: false })).toBe('none');
  });

  it('reports escapes, a snapshot escape, WebKit-only failures and both kinds of flaky test, each once', () => {
    const fast = run({ tier: 'fast', at: '2026-10-01T09:00:00Z', mode: 'some', ranVisual: false, chosen: { tests: ['tests/e2e/a.spec.ts:5'], files: [] } });
    const earlier = run({ at: '2026-09-30T10:00:00Z', results: [res('tests/e2e/a.spec.ts:5', 'passed', 'webkit')] });
    const full = run({
      results: [res('tests/e2e/b.spec.ts:9', 'failed'), res('tests/e2e/a.spec.ts:5', 'failed', 'webkit'), res('tests/e2e/c.spec.ts:3', 'flaky')],
      failedSteps: ['e2e', 'visual'],
    });
    expect(fullRunReport(full, [res('tests/visual/s.spec.ts:1', 'flaky')], [earlier, fast], now)).toEqual([
      'ESCAPE: tests/e2e/b.spec.ts:9 (chromium) “tests/e2e/b.spec.ts:9” failed but verify:fast didn’t choose it. Fix the chooser (scripts/test-impact/choose.ts) and add a test for it.',
      'ESCAPE: the snapshots failed, but verify:fast didn’t run them. Fix storiesCanSee (scripts/lib/paths.ts) or the chooser, and add a test for it.',
      'WebKit only: tests/e2e/a.spec.ts:5 “tests/e2e/a.spec.ts:5” failed in WebKit, which verify:fast doesn’t run.',
      'FLAKY: tests/e2e/c.spec.ts:3 (chromium) “tests/e2e/c.spec.ts:3” failed, then passed on its retry.',
      'FLAKY: tests/visual/s.spec.ts:1 (chromium) “tests/visual/s.spec.ts:1” failed, then passed on its retry.',
      'FLAKY: tests/e2e/a.spec.ts:5 (webkit) “tests/e2e/a.spec.ts:5” has failed and passed on the same code (1× in 30 days).',
    ]);
  });

  it('says when no fast run tested the commit, and leaves out results that never started (ADR 070)', () => {
    const full = run({ results: [{ ...res('tests/e2e/b.spec.ts:9', 'failed'), duration: 0 }] });
    const lines = fullRunReport(full, [], [], now);
    expect(lines[0]).toMatch(/^not counted: 1 test result that failed before starting/);
    expect(lines.slice(1)).toEqual(['no `verify:fast` run tested this commit’s code']);
  });

  it('runs a plan stage by stage, lanes side by side, a lane’s steps in order, every step even after a failure (the owner, 2026-10-31)', async () => {
    const events: string[] = [];
    const gates = new Map<string, () => void>();
    const run = (step: string) => new Promise<TimedStep>((done) => {
      events.push(`start ${step}`);
      gates.set(step, () => { events.push(`end ${step}`); done({ name: step, seconds: 1, ok: step !== 'b' }); });
    });
    const stages: string[] = [];
    const all = runStages([[['a'], ['b', 'c']], [['d']]], run, (s) => stages.push(s.map((x) => x.name).join()));
    await Promise.resolve();
    expect(events).toEqual(['start a', 'start b']); // the two lanes at once; c waits for b
    gates.get('b')!();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['start a', 'start b', 'end b', 'start c']); // b failed: c still runs
    gates.get('c')!();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).not.toContain('start d'); // the next stage waits for a
    gates.get('a')!();
    await new Promise((r) => setTimeout(r, 0));
    expect(events.at(-1)).toBe('start d');
    gates.get('d')!();
    expect((await all).map((s) => `${s.name}:${s.ok}`)).toEqual(['a:true', 'b:false', 'c:true', 'd:true']);
    expect(stages).toEqual(['a,b,c', 'd']); // each stage reported once, in the plan's order
  });
});

describe('a step of the full run, and its log (R-314)', () => {
  it('a command that doesn’t exist gives one result, failed, with why in its file', async () => {
    const dir = testDir('full-run-step');
    const file = join(dir, 'step.log');
    const steps: TimedStep[] = [];
    steps.push(await runStep('nothing', { cwd: dir, env: process.env, file, command: ['cinnabar-no-such-command', []] }));
    await new Promise((resolve) => setTimeout(resolve, 50)); // Node reports both 'error' and 'close': without the guard, the second would close the file again and throw here
    expect(steps.map((s) => [s.name, s.ok])).toEqual([['nothing', false]]);
    expect(readFileSync(file, 'utf8')).toMatch(/verify:commit: nothing didn't start: .*ENOENT/);
  });

  it('a failing command’s output reaches the log under its heading, in the plan’s order, and its file goes', async () => {
    const dir = testDir('full-run-log');
    const fileOf = (step: string) => join(dir, `${step}.log`);
    const failing = await runStep('lint', { cwd: dir, env: process.env, file: fileOf('lint'), command: ['sh', ['-c', 'echo two problems; exit 3']] });
    writeFileSync(fileOf('test'), 'all passed\n');
    const log = join(dir, 'run.log');
    mergeStepLogs(log, [failing, { name: 'test', seconds: 4, ok: true }], fileOf);
    expect(failing.ok).toBe(false);
    expect(readFileSync(log, 'utf8')).toMatch(/===== lint \(\d+ s, failed\) =====\ntwo problems\n\n===== test \(4 s, passed\) =====\nall passed\n$/);
    expect([existsSync(fileOf('lint')), existsSync(fileOf('test'))]).toEqual([false, false]);
  });
});
