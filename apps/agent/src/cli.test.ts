// [AGENT-31] The command line's own entry point, run as a process: what reaches the shell (the exit code) is what a
// script, and `connect` on Linux through the installed command, reads.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { replicaTimeoutMs } from '../../../scripts/lib/load-limits';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { REPO_ROOT } from '../../../scripts/lib/paths';
import { NAME_TAKEN_EXIT } from './commands';
import { READER_CLOSED_EXIT } from './terminal';

/** `cinnabar-agent <args>` on `dir`, as the person's shell runs it, with nothing of their environment's folder. */
const agent = (dir: string, ...args: string[]) =>
  spawnSync(
    join(REPO_ROOT, 'node_modules/.bin/tsx'),
    [join(REPO_ROOT, 'apps/agent/src/cli.ts'), ...args, '--dir', dir],
    {
      encoding: 'utf8',
      env: { ...process.env, CINNABAR_AGENT_DIR: '' },
    },
  );

describe('[AGENT-31] the command line’s exit codes', () => {
  it(
    '[AGENT-31] a name a token has already ends token add with its own exit code, past the entry point’s catch',
    () => {
      const folder = tempDir('agent-cli-entry');
      onTestFinished(() => folder[Symbol.dispose]());
      const dir = join(folder.path, 'agent');
      const first = agent(dir, 'token', 'add', 'claude', '--preset', 'look', '--out', '-');
      expect(first.status, first.stderr).toBe(0);
      const taken = agent(dir, 'token', 'add', 'claude', '--preset', 'look', '--out', '-');
      expect(taken).toMatchObject({ status: NAME_TAKEN_EXIT, stdout: '' });
      expect(taken.stderr).toContain('A token is already called “claude”.');
      expect(NAME_TAKEN_EXIT).not.toBe(1); // told apart from any other failure
      const other = agent(dir, 'token', 'add', 'other', '--preset', 'nonsense', '--out', '-');
      expect(other.status).toBe(1);
    },
    3 * replicaTimeoutMs(),
  ); // three Node processes, each loading tsx
});

describe('[AGENT-31] a reader that closes early', () => {
  it(
    '[AGENT-31] help piped into a command that reads nothing ends quietly, a broken pipe’s exit code, no stack trace',
    () => {
      const folder = tempDir('agent-cli-pipe');
      onTestFinished(() => folder[Symbol.dispose]());
      const tsx = join(REPO_ROOT, 'node_modules/.bin/tsx');
      const cli = join(REPO_ROOT, 'apps/agent/src/cli.ts');
      // `true` exits at once, long before tsx has started the agent, so its first line meets a closed pipe
      const piped = spawnSync(
        'bash',
        ['-c', 'set -o pipefail; "$0" "$1" help --dir "$2" | true', tsx, cli, join(folder.path, 'agent')],
        {
          encoding: 'utf8',
          env: { ...process.env, CINNABAR_AGENT_DIR: '' },
        },
      );
      expect(piped.stderr).toBe('');
      expect(piped.status).toBe(READER_CLOSED_EXIT); // under pipefail: the agent's own code, never a success
    },
    replicaTimeoutMs(),
  ); // one Node process, loading tsx
});
