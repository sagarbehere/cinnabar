import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../lib/paths';
import { testDir } from '../../tests/setup/test-dir';

// The hook as Claude Code runs it: the tool call as JSON on stdin, exit 2 to refuse. The full run's lock
// is read from a folder of the test's own (TEST_IMPACT_DIR), never the machine's.
let dir = '';
beforeEach(() => void (dir = testDir('guard-hook')));

const hook = (command: string) =>
  spawnSync('node', [join(REPO_ROOT, 'scripts/review/guard-hook.mjs')], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
    env: { ...process.env, TEST_IMPACT_DIR: dir },
    encoding: 'utf8',
  });
const holdLock = (pid: number) =>
  writeFileSync(
    join(dir, 'full-run.lock'),
    JSON.stringify({ pid, commit: 'abc1234def', startedAt: new Date().toISOString() }),
  );

describe('the agent’s hook beside a full run (ADR 114)', () => {
  it('refuses a test tool while a live full run holds the lock, and lets other commands through', () => {
    holdLock(process.pid); // this test's own process: alive
    const refused = hook('npx tsc --noEmit');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toMatch(/full run of abc1234/);
    expect(hook('git status').status).toBe(0);
  });

  it('lets a test tool through with no lock, or one whose process is gone', () => {
    expect(hook('npx tsc --noEmit').status).toBe(0);
    holdLock(2 ** 22 + 12345); // above any pid macOS or Linux hands out by default
    expect(hook('npx tsc --noEmit').status).toBe(0);
  });

  it('still refuses what ADR 046 refuses', () => {
    expect(hook('git commit -n -m x').status).toBe(2);
  });

  it('refuses a word boundary in an extended-regex search, naming the fix (ADR 118)', () => {
    const refused = hook(String.raw`git grep -n -E "x\b" -- scripts`);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toMatch(/^Blocked: an extended regex .* use `-w` for a whole word, or `-P` \(ADR 118\)\.$/m);
    expect(hook(String.raw`git grep -n -P "x\b" -- scripts`).status).toBe(0);
  });
});

describe('the agent’s hook and where the shell is (B-14)', () => {
  const at = (command: string, cwd: string) =>
    spawnSync('node', [join(REPO_ROOT, 'scripts/review/guard-hook.mjs')], {
      input: JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } }),
      env: { ...process.env, TEST_IMPACT_DIR: dir },
      encoding: 'utf8',
    });

  it('refuses turning this repository’s hooks off, and lets another repository set its own', () => {
    expect(at('git config core.hooksPath _meta/hooks', process.cwd()).status).toBe(2);
    expect(at('git config core.hooksPath _meta/hooks', dir).status).toBe(0);
  });
});
