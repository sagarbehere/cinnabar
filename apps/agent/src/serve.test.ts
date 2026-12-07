import { fixedClock } from '@cinnabar/core/testing';
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { faultText, startAgent } from './serve';

function folder(): string {
  const dir = tempDir('agent-serve');
  onTestFinished(() => dir[Symbol.dispose]());
  return join(dir.path, 'agent');
}

describe('[AGENT-01] [AGENT-32] serve’s refusals', () => {
  const start = (dir: string) => startAgent(dir, { clock: fixedClock(), uid: process.getuid!() });

  it('[AGENT-32] refuses a folder others can use, before writing anything in it', async () => {
    const dir = folder();
    mkdirSync(dir, { mode: 0o755 });
    chmodSync(dir, 0o755);
    await expect(start(dir)).rejects.toThrow(
      `Others can use ${dir}: make it the user’s alone (chmod 700) or choose another folder.`,
    );
  });

  it('[AGENT-33] refuses an installation that has joined no account', async () => {
    await expect(start(folder())).rejects.toThrow(
      'This installation hasn’t joined an account: cinnabar-agent join first.',
    );
  });
});

describe('[AGENT-34] [SYNC-09] a fault opening, serving or closing the replica', () => {
  it('[AGENT-34] is said by its code or kind, never its message', () => {
    const inUse = Object.assign(new Error('listen EADDRINUSE: “Pick up the cinnamon”'), { code: 'EADDRINUSE' });
    expect(faultText('start', inUse)).toBe('The agent couldn’t start (EADDRINUSE): see its log.');
    const text = faultText('stop', new TypeError('“Pick up the cinnamon” is too long'));
    expect(text).toMatch(/^The agent couldn’t stop \(.+\): see its log\.$/);
    expect(text).not.toContain('cinnamon');
  });
});
