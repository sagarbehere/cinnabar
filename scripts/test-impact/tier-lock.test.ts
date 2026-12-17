import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { LockFile, tryLock } from '@cinnabar/storage/process-lock';
import { acquireFullRunLock, FULL_RUN_ENV, runningFullRun, runOf, waitForFullRun } from './tier-lock';
import { hangBoundMs } from '../lib/load-limits';
import { REPO_ROOT } from '../lib/paths';
import { testDir } from '../../tests/setup/test-dir';

// ADR 065, ADR 257: the two test tiers don't run at the same time on one machine. Each test has a folder of its own
// (TEST_IMPACT_DIR), holding a real lock: another connection of this process holds it as another run would.
let dir = '';
const before = { impact: process.env.TEST_IMPACT_DIR, run: process.env[FULL_RUN_ENV] };
beforeEach(() => {
  dir = testDir('tier-lock');
  process.env.TEST_IMPACT_DIR = dir;
  delete process.env[FULL_RUN_ENV];
});
afterEach(() => {
  for (const [name, value] of [
    ['TEST_IMPACT_DIR', before.impact],
    [FULL_RUN_ENV, before.run],
  ] as const)
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
});

const record = (o: { pid?: number; run?: string } = {}) =>
  JSON.stringify({
    pid: o.pid ?? process.pid,
    commit: 'abc1234def',
    startedAt: '2026-12-17T10:07:00.000Z',
    run: o.run ?? 'r1',
  });
/** The lock held as another run holds it, with its record (or none): how to let it go. */
function heldByARun(text: string | null = record()): () => void {
  const release = tryLock(new LockFile(dir, 'full-run.lock.sqlite'), 0)!;
  onTestFinished(release);
  if (text !== null) writeFileSync(join(dir, 'full-run.json'), text);
  return release;
}
/**
 * A fake sleep that counts its calls, runs `then` each time, and throws past `limit`. An instant sleep
 * never yields to the event loop, so a wait that never ends would spin its worker for good: Vitest's
 * timeout can't fire, and killing the run leaves the worker behind (it loaded every full run for hours).
 */
const fakeSleep = (then: () => void = () => undefined, limit = 10) => {
  const s = {
    calls: 0,
    sleep: async () => {
      s.calls++;
      if (s.calls > limit) throw new Error(`slept ${limit} times: this wait would never end`);
      then();
    },
  };
  return s;
};

describe('the lock between the test tiers (ADR 065, ADR 257)', () => {
  it('names a run by its record; one not yet written, half-written, or an ended run’s is a full run not yet named', () => {
    const named = runOf(record());
    expect(named.record?.commit).toBe('abc1234def');
    expect(named.words).toBe(`the full run of abc1234 (started 10:07, pid ${process.pid})`);
    for (const text of [null, '{"pid": 4', '{"pid": "42"}', record({ pid: 2 ** 22 + 12345 })])
      expect(runOf(text), String(text)).toEqual({
        record: null,
        words: 'a full run (just started: its commit not yet known)',
      });
  });

  it('a run holds the lock while it holds it, record or none; let go, a record left behind names nothing', () => {
    expect(runningFullRun()).toBeNull();
    const release = heldByARun(null);
    expect(runningFullRun()?.words).toMatch(/^a full run \(just started/);
    writeFileSync(join(dir, 'full-run.json'), record());
    expect(runningFullRun()?.record?.run).toBe('r1');
    release();
    expect(runningFullRun()).toBeNull();
  });

  it('waits while a run holds the lock, says so once, and goes on when it ends', async () => {
    const release = heldByARun();
    const said: string[] = [];
    const log = console.log;
    console.log = (line: string) => void said.push(line);
    onTestFinished(() => void (console.log = log));
    const s = fakeSleep(() => s.calls === 2 && release());
    await waitForFullRun('verify:fast', { sleep: s.sleep });
    expect(s.calls).toBe(2);
    expect(said).toEqual([
      `verify:fast: waiting for the full run of abc1234 (started 10:07, pid ${process.pid}) to finish (ADR 065, ADR 085); a run that hangs holds it until its process is stopped`,
    ]);
  });
});

describe('checks started by hand wait for the full run too (ADR 085)', () => {
  it('a step the run started goes on; another run’s id, or a run not yet named, exempts nothing', async () => {
    const release = heldByARun();
    const s = fakeSleep(() => release());
    await waitForFullRun('test', { sleep: s.sleep, exempt: 'r1' });
    expect(s.calls).toBe(0);
    await waitForFullRun('test', { sleep: s.sleep, exempt: 'r2' });
    expect(s.calls).toBe(1);
    rmSync(join(dir, 'full-run.json')); // a run that has taken the lock and not yet written its record
    const unnamed = heldByARun(null);
    const t = fakeSleep(() => unnamed());
    await waitForFullRun('test', { sleep: t.sleep }); // no variable, no record: still waits
    expect(t.calls).toBe(1);
  });

  it('npm test, typecheck and arch:check start by waiting', () => {
    const scripts = (
      JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    ).scripts;
    expect(scripts.test).toMatch(/^tsx scripts\/wait-for-full-run\.ts test && /);
    expect(scripts.typecheck).toMatch(
      /^tsx scripts\/wait-for-full-run\.ts typecheck && tsx scripts\/arch\/test-names\.ts && /,
    ); // the scan before tsc (ADR 085, review F2)
    expect(scripts['arch:check']).toBe('tsx scripts/arch/check.ts');
    expect(readFileSync(join(REPO_ROOT, 'scripts/arch/check.ts'), 'utf8')).toMatch(
      /\nawait waitForFullRun\('arch:check'\);[^\n]*\nprocess\.exit\(main\(\)\);/,
    );
  });
});

describe('taking the lock (ADR 065, ADR 257)', () => {
  it('takes a free lock, writes its record and puts its id where its steps inherit it; let go, it is free', async () => {
    const release = await acquireFullRunLock('abc1234def');
    const run = runningFullRun(); // asked through another connection: this process holds it
    expect(run?.record).toMatchObject({ pid: process.pid, commit: 'abc1234def' });
    expect(process.env[FULL_RUN_ENV]).toBe(run?.record?.run); // every step it starts inherits it (ADR 085)
    release();
    expect(runningFullRun()).toBeNull();
  });

  it(
    'waits while another run holds it, then takes it; a record left by an ended run is no wait',
    async () => {
      const other = heldByARun(record({ run: 'other' }));
      const s = fakeSleep(() => other());
      const release = await acquireFullRunLock('abc1234def', { sleep: s.sleep });
      expect(s.calls).toBe(1);
      expect(runningFullRun()?.record?.commit).toBe('abc1234def');
      release();
      writeFileSync(join(dir, 'full-run.json'), record({ run: 'ended' }));
      const t = fakeSleep();
      (await acquireFullRunLock('abc1234def', { sleep: t.sleep }))();
      expect(t.calls).toBe(0);
    },
    hangBoundMs(10_000),
  ); // each take waits a second first
});

describe('npm scripts that start a test or check tool wait for a full run (ADR 085, Q61, R-97)', () => {
  const scripts = (
    JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
  ).scripts;
  /** Scripts that wait inside their own code (`waitForFullRun`). */
  const WAITS_INSIDE = new Set(['verify:fast', 'arch:check', 'arch:ratchet', 'arch:spec']);
  /** Scripts that start a tool and still don't wait, each with its reason. */
  const EXEMPT: Record<string, string> = {
    'spec:check': 'Q61: reads the spec and test names; light, and the commit hook runs it',
    'phase:exit': 'the same reading as spec:check',
    'docs:check': 'Q61: compares generated docs; light, and the commit hook runs it',
    'docs:gen': 'writes the generated docs; light',
    gen: 'generates the filter parser; light',
    icons: 'makes the icon PNGs with `tauri icon`; no test tool',
    'deploy:web': 'builds and uploads the web app; no test tool',
    'deploy:relay': 'copies and installs the relay on a server; no test tool',
    testflight: 'builds and uploads the iOS app; no test tool',
    'release:mac': 'builds, notarizes and publishes the Mac app; no test tool',
    'release:agent': 'builds, notarizes and publishes the agent; no test tool',
    'agent:package': 'bundles the agent and writes its downloads; no test tool',
    'gen:check': 'compares the generated parser; light',
    'verify:commit': 'is the full run: it takes the lock itself',
    'test:report': 'reads the run log',
    'review:record': 'stores a review result',
    'large-export': 'writes an export of the large seed, in memory; no test tool',
  };
  it('each waits first, waits inside, or is exempt with a reason; none is both', () => {
    // A tool anywhere in the command, after `&&`, `;` or `cd x &&` too (review F2 of ffdc801).
    const tool =
      /(?:^|&&|;|\|\|)\s*(?:npx\s+)?(?:vitest|playwright|eslint|stylelint|prettier|cargo|depcruise|tsc|tsx scripts\/(?!wait-for-full-run))/;
    for (const [name, command] of Object.entries(scripts)) {
      if (!tool.test(command)) continue;
      const waits = command.startsWith(`tsx scripts/wait-for-full-run.ts ${name} && `) || WAITS_INSIDE.has(name);
      expect(waits !== name in EXEMPT, `${name}: ${command}`).toBe(true);
    }
    for (const name of Object.keys(EXEMPT)) expect(scripts[name], name).toBeDefined();
    // Those trusted to wait inside do: their entry file calls waitForFullRun (review F2 of ffdc801).
    for (const name of WAITS_INSIDE) {
      const entry = /tsx (scripts\/\S+\.ts)/.exec(scripts[name] ?? '')?.[1];
      expect(entry && readFileSync(join(REPO_ROOT, entry), 'utf8'), name).toMatch(/await waitForFullRun\(/);
    }
  });
});
