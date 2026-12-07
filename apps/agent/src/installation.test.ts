import { fixedClock } from '@cinnabar/core/testing';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { forgetInstallation, installationFiles, joinAccount } from './installation';
import { takeLock } from './lock';

/** A phrase Evolu accepts (BIP-39's checksum holds). */
const PHRASE = [...Array<string>(23).fill('abandon'), 'art'].join(' ');
const RELAY = 'wss://relay.example';

function folder(): string {
  const dir = tempDir('agent-installation');
  onTestFinished(() => dir[Symbol.dispose]());
  return join(dir.path, 'agent');
}
const options = { uid: process.getuid!(), clock: fixedClock(), logger: { warn: () => {} }, waitMs: 0 };
const joining = (dir: string, asked: Partial<{ phrase: string; relay: string; name: string }> = {}) =>
  joinAccount({ dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent', ...asked }, options);

describe('[AGENT-33] joining', () => {
  it('[AGENT-33] refuses what isn’t a phrase, a relay or a name before keeping anything', async () => {
    const dir = folder();
    await expect(joining(dir, { phrase: 'not a phrase' })).rejects.toThrow('That isn’t a recovery phrase');
    await expect(joining(dir, { relay: 'http://relay.example' })).rejects.toThrow(/wss/);
    await expect(joining(dir, { name: 'agent:me' })).rejects.toThrow('kept for AI agents');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('[AGENT-33] refuses an installation that has joined already, and one whose service runs', async () => {
    const joined = folder();
    mkdirSync(joined, { recursive: true, mode: 0o700 });
    writeFileSync(installationFiles(joined).phrase, PHRASE);
    await expect(joining(joined)).rejects.toThrow('has joined an account already: forget it first');
    const running = folder();
    mkdirSync(running, { recursive: true, mode: 0o700 });
    const release = takeLock(installationFiles(running).lock);
    await expect(joining(running)).rejects.toThrow('The agent’s service is running');
    release();
    expect(existsSync(installationFiles(running).phrase)).toBe(false);
  });
});

describe('[AGENT-33] forgetting', () => {
  it('[AGENT-33] removes the replica, the phrase, the settings, the logs and the lock left behind, and nothing else', () => {
    const dir = folder();
    mkdirSync(join(dir, 'audit'), { recursive: true });
    const kept = ['notes.txt'];
    const theirs = ['settings.json', 'phrase', 'agent.log', 'agent.log.1', 'service.lock', 'a1b2.db', 'a1b2.db-wal'];
    for (const name of [...theirs, 'a1b2.db-shm', 'a1b2.db-journal', ...kept]) writeFileSync(join(dir, name), '');
    writeFileSync(join(dir, 'audit', '2026-12-07.jsonl'), '');
    expect(forgetInstallation(dir)).toEqual([...theirs, 'a1b2.db-shm', 'a1b2.db-journal', 'audit'].sort());
    expect(readdirSync(dir)).toEqual(kept);
  });

  it('[AGENT-33] refuses while the service runs, removing nothing', () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'phrase'), PHRASE);
    const release = takeLock(installationFiles(dir).lock);
    expect(() => forgetInstallation(dir)).toThrow('The agent’s service is running');
    expect(readdirSync(dir).sort()).toEqual(['phrase', 'service.lock']);
    release();
  });
});
