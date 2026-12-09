import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acquireFullRunLock,
  FULL_RUN_PID_ENV,
  holder,
  lockState,
  releaseIfMine,
  runningFullRun,
  waitForFullRun,
} from './tier-lock';
import { REPO_ROOT } from '../lib/paths';
import { testDir } from '../../tests/setup/test-dir';

// ADR 065: the two test tiers don't run at the same time on one machine.

const lock = (pid: number, startedAt = new Date().toISOString()) =>
  JSON.stringify({ pid, commit: 'abc1234def', startedAt });
/** A lock file as read, written just now. */
const read = (text: string, writtenAt = Date.now()) => ({ text, writtenAt });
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

describe('the lock between the test tiers (ADR 065)', () => {
  it('names a running full run; none, a broken file, or a process that is gone (a crashed run) hold nothing', () => {
    const at = '2026-10-10T19:05:00.000Z';
    const soon = Date.parse(at) + 60_000;
    expect(holder(read(lock(42, at)), () => true, soon)).toEqual({ pid: 42, commit: 'abc1234def', startedAt: at });
    expect(holder(read(lock(42, at)), () => true, soon + 60 * 60_000)).toBeNull(); // over an hour: a crash whose pid was reused
    expect(holder(read(lock(42)), () => false)).toBeNull();
    expect(holder(null, () => true)).toBeNull();
    expect(holder(read('{"pid": 4'), () => true)).toBeNull();
    expect(holder(read('{"pid": "42"}'), () => true)).toBeNull();
  });

  it('waits while the full run holds the lock, says so once, and goes on when it ends', async () => {
    const reads = [read(lock(42)), read(lock(42)), null];
    const s = fakeSleep();
    await waitForFullRun('verify:fast', { read: () => reads.shift() ?? null, alive: () => true, sleep: s.sleep });
    expect(s.calls).toBe(2);
  });

  it('does not wait for itself, or for a lock left by a run that crashed', async () => {
    const s = fakeSleep();
    await waitForFullRun('verify:commit', { read: () => read(lock(process.pid)), alive: () => true, sleep: s.sleep });
    await waitForFullRun('verify:fast', { read: () => read(lock(42)), alive: () => false, sleep: s.sleep });
    expect(s.calls).toBe(0);
  });
});

describe('checks started by hand wait for the full run too (ADR 085)', () => {
  it('a step the full run started goes on; anything else waits, and a variable naming another run exempts nothing', async () => {
    const s = fakeSleep();
    const held = () => {
      const reads = [read(lock(42)), null]; // held once, then free: code that doesn't know the exemption waits once instead of forever
      return () => reads.shift() ?? null;
    };
    await waitForFullRun('test', { read: held(), alive: () => true, sleep: s.sleep, exempt: '42' });
    expect(s.calls).toBe(0);
    await waitForFullRun('test', { read: held(), alive: () => true, sleep: s.sleep, exempt: '41' });
    expect(s.calls).toBe(1);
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

describe('taking the lock (ADR 065)', () => {
  let dir: string;
  const before = process.env.TEST_IMPACT_DIR;
  const pidBefore = process.env[FULL_RUN_PID_ENV];
  beforeEach(() => {
    dir = testDir('tier-lock');
    process.env.TEST_IMPACT_DIR = dir;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.TEST_IMPACT_DIR;
    else process.env.TEST_IMPACT_DIR = before;
    if (pidBefore === undefined) delete process.env[FULL_RUN_PID_ENV];
    else process.env[FULL_RUN_PID_ENV] = pidBefore;
  });
  const file = () => join(dir, 'full-run.lock');
  const mine = () => JSON.parse(readFileSync(file(), 'utf8')).pid;

  it('takes a free lock, naming this process and its commit', async () => {
    await acquireFullRunLock('abc1234def');
    expect(mine()).toBe(process.pid);
    expect(JSON.parse(readFileSync(file(), 'utf8')).commit).toBe('abc1234def');
    expect(process.env[FULL_RUN_PID_ENV]).toBe(String(process.pid)); // every step it starts inherits it (ADR 085)
  });

  it('takes over a lock left by a crash', async () => {
    writeFileSync(file(), lock(999_999));
    await acquireFullRunLock('abc1234def', { alive: (pid) => pid === process.pid });
    expect(mine()).toBe(process.pid);
  });

  it('waits while another full run holds it, then takes it', async () => {
    writeFileSync(file(), lock(42));
    const s = fakeSleep(() => rmSync(file())); // the other run ends and drops its lock
    await acquireFullRunLock('abc1234def', { sleep: s.sleep, alive: () => true });
    expect(s.calls).toBe(1);
    expect(existsSync(file()) && mine()).toBe(process.pid);
  });

  it('waits on a lock still being written, instead of taking it over (review F1)', async () => {
    writeFileSync(file(), '{"pid": 4');
    expect(lockState(read('{"pid": 4'), () => true).state).toBe('unreadable');
    expect(lockState(read('', Date.now() - 11_000), () => true).state).toBe('stale'); // review 3 F1: a run killed while writing it
    const s = fakeSleep(() => rmSync(file()));
    await acquireFullRunLock('abc1234def', { sleep: s.sleep, alive: () => true });
    expect(s.calls).toBe(1);
    expect(mine()).toBe(process.pid);
  });

  it("on exit drops its own lock and leaves another run's (review F2)", () => {
    writeFileSync(file(), lock(42));
    releaseIfMine(process.pid);
    expect(existsSync(file())).toBe(true);
    writeFileSync(file(), lock(process.pid));
    releaseIfMine(process.pid);
    expect(existsSync(file())).toBe(false);
  });

  it('takes over a lock left empty by a run killed while writing it (review 3 F1)', async () => {
    writeFileSync(file(), '');
    const old = new Date(Date.now() - 60_000);
    utimesSync(file(), old, old);
    await acquireFullRunLock('abc1234def', { alive: () => true, sleep: fakeSleep().sleep });
    expect(mine()).toBe(process.pid);
  });
});

describe('the agent’s hook asks for the running full run (ADR 114)', () => {
  it('names the run holding the lock while its process lives, and none when it is gone or there is no lock', () => {
    expect(runningFullRun({ read: () => read(lock(42)), alive: () => true })?.commit).toBe('abc1234def');
    expect(runningFullRun({ read: () => read(lock(42)), alive: () => false })).toBeNull();
    expect(runningFullRun({ read: () => null, alive: () => true })).toBeNull();
  });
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
