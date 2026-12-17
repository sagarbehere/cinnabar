import { fixedClock } from '@cinnabar/core/testing';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { forgetInstallation, installationFiles, joinAccount } from './installation';
import { takeLock } from './lock';
import type { openReplica } from './replica';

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

  it('[AGENT-33] [AGENT-31] refuses while a command changes the settings, keeping nothing', async () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const release = takeLock(installationFiles(dir).settingsLock);
    onTestFinished(release);
    await expect(joining(dir)).rejects.toThrow('Another cinnabar-agent command is changing the settings');
    // ADR 256: the locks' files stay; a held one's journal beside it
    expect(readdirSync(dir).sort()).toEqual([
      'service.lock.sqlite',
      'settings.lock.sqlite',
      'settings.lock.sqlite-journal',
    ]);
  });

  it('[AGENT-33] refuses an installation that has joined already, and one whose service runs', async () => {
    const joined = folder();
    mkdirSync(joined, { recursive: true, mode: 0o700 });
    writeFileSync(installationFiles(joined).phrase, PHRASE);
    writeFileSync(installationFiles(joined).joined, ''); // a join that finished
    await expect(joining(joined)).rejects.toThrow('has joined an account already: forget it first');
    const running = folder();
    mkdirSync(running, { recursive: true, mode: 0o700 });
    const release = takeLock(installationFiles(running).lock);
    await expect(joining(running)).rejects.toThrow('The agent’s service is running');
    release();
    expect(existsSync(installationFiles(running).phrase)).toBe(false);
  });
});

describe('[AGENT-33] a join that fails to open the replica', () => {
  /** A replica that has caught up with an account whose home time zone is set, closing when asked. */
  const openedFine = (async () => ({
    runner: { settled: async () => {}, zone: () => 'Asia/Kolkata' },
    whenCaughtUp: async () => true,
    caughtUp: () => true,
    close: async () => {},
  })) as unknown as typeof openReplica;

  it('[AGENT-33] puts the phrase and settings back as they were, so it can be tried again', async () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(installationFiles(dir).joined, ''); // [AGENT-43] a stale mark, left without a phrase: cleared
    const settings = installationFiles(dir).settings;
    writeFileSync(settings, '{"tokens": [{"id": "kept as it was"}]}');
    const failing = (() => Promise.reject(new Error('the database couldn’t open'))) as typeof openReplica;
    await expect(
      joinAccount({ dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent' }, { ...options, open: failing }),
    ).rejects.toThrow('the database couldn’t open');
    expect([existsSync(installationFiles(dir).phrase), readFileSync(settings, 'utf8')]).toEqual([
      false,
      '{"tokens": [{"id": "kept as it was"}]}',
    ]);
    expect(existsSync(installationFiles(dir).joined)).toBe(false); // [AGENT-43] nothing for a service to start on
    const joined = await joinAccount(
      { dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent' },
      { ...options, open: openedFine },
    );
    expect(joined).toEqual({ caughtUp: true, lines: ['Joined the account. This installation is “Studio agent”.'] });
    expect(readFileSync(installationFiles(dir).phrase, 'utf8')).toBe(`${PHRASE}\n`);
  });

  it('[AGENT-33] with no settings before, leaves none, only the locks’ files', async () => {
    const dir = folder();
    const failing = (() => Promise.reject(new Error('no'))) as typeof openReplica;
    await expect(
      joinAccount({ dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent' }, { ...options, open: failing }),
    ).rejects.toThrow('no');
    expect(readdirSync(dir).sort()).toEqual(['service.lock.sqlite', 'settings.lock.sqlite']);
  });
});

describe('[AGENT-33] a join that didn’t finish', () => {
  it('[AGENT-33] [AGENT-43] is finished by the same account’s join, its mark left only then; another account’s is refused', async () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const files = installationFiles(dir);
    writeFileSync(files.phrase, `${PHRASE}\n`); // a join stopped while it caught up: its phrase, no mark
    const other = [...Array<string>(23).fill('zoo'), 'vote'].join(' '); // another account's, its checksum sound
    const failing = (() => Promise.reject(new Error('the database couldn’t open'))) as typeof openReplica;
    await expect(
      joinAccount({ dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent' }, { ...options, open: failing }),
    ).rejects.toThrow('couldn’t open');
    // failing again, it stays as it was: the phrase kept, still no mark, nothing for a service to start on
    expect([existsSync(files.phrase), existsSync(files.joined)]).toEqual([true, false]);
    await expect(joining(dir, { phrase: other })).rejects.toThrow(
      'A join of another account didn’t finish here: join it again with that account’s phrase, or forget it first',
    );
    expect([readFileSync(files.phrase, 'utf8'), existsSync(files.joined)]).toEqual([`${PHRASE}\n`, false]);
    const opened = (async () => ({
      whenCaughtUp: async () => true,
      runner: { settled: async () => {}, zone: () => 'Europe/Berlin' },
      close: async () => {},
    })) as unknown as typeof openReplica;
    expect(
      (await joinAccount({ dir, phrase: PHRASE, relay: RELAY, name: 'Studio agent' }, { ...options, open: opened }))
        .lines,
    ).toEqual(['Joined the account. This installation is “Studio agent”.']);
    expect(existsSync(files.joined)).toBe(true);
    await expect(joining(dir)).rejects.toThrow('has joined an account already');
  });
});

describe('[AGENT-33] forgetting', () => {
  it('[AGENT-33] removes the replica, the phrase, the settings, the logs and an earlier version’s locks left behind; nothing else, not the locks’ files', () => {
    const dir = folder();
    mkdirSync(join(dir, 'audit'), { recursive: true });
    // [AGENT-32] the Mac's install keeps its program here: not forget's; nor a file only named like a write's
    const kept = ['notes.txt', 'notes.txt.0a1b2c3d4e5f.tmp', 'phrase.tmp', 'program'];
    mkdirSync(join(dir, 'program'));
    const theirs = [
      'settings.json',
      'phrase',
      'joined', // [AGENT-43] the mark a finished join left: no service starts after a forget
      'agent.log',
      'agent.log.1',
      'service.lock', // an earlier version's locks and their takers' files, left by a process that ended
      'settings.lock',
      'service.lock.takeover',
      'service.lock.0a1b2c.new',
      'settings.lock.0a1b2c.new', // a settings command's taker, killed: its file goes too
      'a1b2.db',
      'a1b2.db-wal',
      'phrase.0a1b2c3d4e5f.tmp', // a write of the phrase killed before its rename: it holds the phrase
      'settings.json.ffffffffffff.tmp',
    ];
    for (const name of [...theirs, 'a1b2.db-shm', 'a1b2.db-journal', ...kept.filter((k) => k !== 'program')])
      writeFileSync(join(dir, name), '');
    writeFileSync(join(dir, 'audit', '2026-12-07.jsonl'), '');
    expect(forgetInstallation(dir)).toEqual([...theirs, 'a1b2.db-shm', 'a1b2.db-journal', 'audit'].sort());
    // ADR 256 decision 3: the locks' files stay, forget's own included
    expect(readdirSync(dir).sort()).toEqual([...kept, 'service.lock.sqlite', 'settings.lock.sqlite'].sort());
  });

  it('[AGENT-33] [AGENT-31] refuses while a command changes the settings, removing nothing', () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'phrase'), PHRASE);
    const release = takeLock(installationFiles(dir).settingsLock);
    expect(() => forgetInstallation(dir)).toThrow('Another cinnabar-agent command is changing the settings');
    expect(readdirSync(dir).sort()).toEqual([
      'phrase',
      'service.lock.sqlite',
      'settings.lock.sqlite',
      'settings.lock.sqlite-journal',
    ]);
    release();
  });

  it('[AGENT-33] refuses while the service runs, removing nothing', () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'phrase'), PHRASE);
    const release = takeLock(installationFiles(dir).lock);
    expect(() => forgetInstallation(dir)).toThrow('The agent’s service is running');
    expect(readdirSync(dir).sort()).toEqual(['phrase', 'service.lock.sqlite', 'service.lock.sqlite-journal']);
    release();
  });
});
