// ADR 252 decision 3: once the full run is stopped, no step starts. Its own file: stopping is for the process's life.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testDir } from '../../tests/setup/test-dir';
import { haltSteps, runStep } from './full-run';

describe('ADR 252: a full run stopped for memory', () => {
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
