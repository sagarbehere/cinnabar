// ADR 252 decisions 3 and 4: once the full run is stopped, no step starts. Its own file: stopping is for the process's
// life, so a test that needs a step to start comes first.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testDir } from '../../tests/setup/test-dir';
import { isRunning } from '../lib/temp-dir';
import { haltSteps, onStopSignal, runStep, stopRunningSteps } from './full-run';

/** The longest a timer waits: a grace that never ends within the test. */
const NEVER = 2 ** 31 - 1;

describe('ADR 252: a full run stopped for memory', () => {
  it('a step that ignores SIGTERM ends with a second signal: the exit kills what is left', async () => {
    const dir = testDir('full-run-stubborn');
    const pidFile = join(dir, 'step.pid');
    const termed = join(dir, 'termed');
    const script = `const fs = require('node:fs'); process.on('SIGTERM', () => fs.writeFileSync(${JSON.stringify(termed)}, '')); fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 3600000);`;
    onTestFinished(() => void stopRunningSteps('SIGKILL')); // a test that fails early leaves no step behind
    const running = runStep('stubborn', {
      cwd: dir,
      env: process.env,
      file: join(dir, 'stubborn.log'),
      command: [process.execPath, ['-e', script]],
    });
    while (!existsSync(pidFile) || readFileSync(pidFile, 'utf8') === '') await new Promise((r) => setTimeout(r, 20));
    const pid = Number(readFileSync(pidFile, 'utf8'));
    let exits = 0;
    const signal = onStopSignal(() => {
      exits++;
      stopRunningSteps('SIGKILL'); // what the full run's exit handler does
    }, NEVER);
    signal(); // the first: SIGTERM, which this step hears and ignores
    while (!existsSync(termed)) await new Promise((r) => setTimeout(r, 20));
    expect(isRunning(pid)).toBe(true);
    expect(exits).toBe(0);
    signal(); // the second: exits at once
    expect(exits).toBe(1);
    expect((await running).ok).toBe(false);
    expect(isRunning(pid)).toBe(false);
  });

  it('starts no step after it stopped: a later stage’s, or a judged step’s retry', async () => {
    const dir = testDir('full-run-halt');
    const marker = join(dir, 'ran');
    expect(haltSteps()).toBe(0); // nothing running yet
    const step = await runStep('later', {
      cwd: dir,
      env: process.env,
      file: join(dir, 'later.log'),
      command: [process.execPath, ['-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, '')`]],
    });
    expect(step.ok).toBe(false);
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(join(dir, 'later.log'), 'utf8')).toContain('the full run was stopped before it (ADR 252)');
  });
});
