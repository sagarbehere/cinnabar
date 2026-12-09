import { fixedClock } from '@cinnabar/core/testing';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { installationFiles } from './installation';
import { closeEach, faultText, startAgent } from './serve';
import { NEW_SETTINGS, settingsText } from './settings';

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

  it('[AGENT-33] refuses a join that didn’t finish: its phrase and settings, no mark', async () => {
    const dir = folder();
    mkdirSync(dir, { mode: 0o700 });
    const files = installationFiles(dir);
    writeFileSync(files.phrase, 'a phrase\n');
    writeFileSync(files.settings, settingsText({ ...NEW_SETTINGS, relay: 'wss://relay.example' }));
    await expect(start(dir)).rejects.toThrow(
      'A join didn’t finish here: cinnabar-agent join again with the same phrase first.',
    );
  });
});

describe('[AGENT-34] [SYNC-09] a fault opening, serving or closing the replica', () => {
  it('[AGENT-34] is said by its code or kind, never its message', () => {
    const inUse = Object.assign(new Error('listen EADDRINUSE: “Pick up the cinnamon”'), { code: 'EADDRINUSE' });
    expect(faultText('start', inUse)).toBe(
      'The agent couldn’t start: another program uses its port (EADDRINUSE); cinnabar-agent port set <n> chooses another.',
    );
    const text = faultText('stop', new TypeError('“Pick up the cinnamon” is too long'));
    expect(text).toMatch(/^The agent couldn’t stop \(.+\): see its log\.$/);
    expect(text).not.toContain('cinnamon');
  });
});

describe('[AGENT-34] stopping', () => {
  it('[AGENT-34] closes every part though one fails, logs each failure by its kind, and gives back the first with its code', async () => {
    const warned: unknown[] = [];
    const closed: string[] = [];
    const busy = Object.assign(new Error('“Pick up the cinnamon” is busy'), { code: 'EBUSY' });
    const first = await closeEach(
      [
        async () => {
          closed.push('service');
          throw busy;
        },
        async () => {
          closed.push('replica');
          throw new TypeError('“Pick up the cinnamon”');
        },
      ],
      { warn: (message, data) => void warned.push({ message, data }) },
    );
    expect(closed).toEqual(['service', 'replica']);
    expect(first).toBe(busy);
    expect(faultText('stop', first)).toBe('The agent couldn’t stop (EBUSY): see its log.');
    expect(warned).toHaveLength(2);
    expect(JSON.stringify(warned)).not.toContain('cinnamon');
    expect(await closeEach([async () => {}], { warn: () => {} })).toBeNull();
  });
});
