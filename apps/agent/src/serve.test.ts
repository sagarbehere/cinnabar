import { fixedClock } from '@cinnabar/core/testing';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { replicaTimeoutMs } from '../../../scripts/lib/load-limits';
import { LOCK_WAIT_MS } from './lock';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir, tempDirWithin } from '../../../scripts/lib/temp-dir';
import { CONTROL_PATH_MAX_BYTES } from './control';
import { installationFiles } from './installation';
import { closeEach, faultText, startAgent } from './serve';
import { NEW_SETTINGS, settingsText } from './settings';

function folder(): string {
  const dir = tempDir('agent-serve');
  onTestFinished(() => dir[Symbol.dispose]());
  return join(dir.path, 'agent');
}

/**
 * An installation that has joined, in a folder whose control socket's path fits, with a phrase the replica can't open:
 * a start gets past its checks and the lock, and fails opening the replica.
 */
function joinedHere(): { dir: string; files: ReturnType<typeof installationFiles> } {
  const short = tempDirWithin('agent-serve', CONTROL_PATH_MAX_BYTES - '/a/control.sock'.length);
  onTestFinished(() => short[Symbol.dispose]());
  const dir = join(short.path, 'a');
  mkdirSync(dir, { mode: 0o700 });
  const files = installationFiles(dir);
  writeFileSync(files.phrase, 'not a phrase the replica opens\n');
  writeFileSync(files.settings, settingsText({ ...NEW_SETTINGS, relay: 'wss://relay.example' }));
  writeFileSync(files.joined, '');
  return { dir, files };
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

describe('[AGENT-33] a service started while a forget holds the lock', () => {
  it(
    '[AGENT-33] reads the installation only once it holds the lock: one forgotten meanwhile is refused, never opened',
    async () => {
      const { dir, files } = joinedHere();
      // another process holds the lock and removes what `forget` removes under it, then ends, letting it go
      const lock = fileURLToPath(new URL('../../../packages/storage/src/process-lock.ts', import.meta.url));
      const forgetting = spawn(process.execPath, [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `const { LockFile, tryLock } = await import(${JSON.stringify(lock)});
      const { rmSync } = await import('node:fs');
      tryLock(new LockFile(${JSON.stringify(dir)}, ${JSON.stringify(files.lock.name)}), 0);
      console.log('holding');
      await new Promise((r) => setTimeout(r, FORGET_MS));
      rmSync(${JSON.stringify(files.joined)}); rmSync(${JSON.stringify(files.phrase)});`.replace(
          'FORGET_MS',
          String(LOCK_WAIT_MS / 4),
        ),
      ]);
      onTestFinished(() => void forgetting.kill());
      await new Promise<void>((resolve, reject) => {
        forgetting.stdout.on('data', (d: Buffer) => d.toString().includes('holding') && resolve());
        forgetting.on('close', (code) => reject(new Error(`the forgetting process ended first (${code})`)));
      });
      // waits for the lock, which the forget lets go within the wait
      await expect(startAgent(dir, { clock: fixedClock(), uid: process.getuid!() })).rejects.toThrow(
        'This installation hasn’t joined an account: cinnabar-agent join first.',
      );
    },
    replicaTimeoutMs(),
  ); // a Node process loading tsx
});

describe('[AGENT-31] the port a service listens on', () => {
  it('[AGENT-31] one left by a service that ended without stopping is gone once a new one holds the lock', async () => {
    const { dir, files } = joinedHere();
    writeFileSync(files.listening, '4791\n'); // its port, kept after it was killed
    await expect(startAgent(dir, { clock: fixedClock(), uid: process.getuid!() })).rejects.toThrow(
      /^The agent couldn’t start/,
    ); // the replica can't open: past the lock, before any listening
    expect(existsSync(files.listening)).toBe(false);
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
