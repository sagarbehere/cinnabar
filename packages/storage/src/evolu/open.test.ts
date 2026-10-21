import { tmpdir } from 'node:os';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testDir } from '../../../../tests/setup/test-dir';
import { openEvoluNode } from './node';
import { isRecoveryPhrase } from './open';

describe('opening Evolu', () => {
  it('[UI-73] says whether the data lasts once the database closes: not in memory, yes in a file', async () => {
    const inMemory = await openEvoluNode({ appName: 'lasting-memory', dir: tmpdir(), memoryOnly: true });
    onTestFinished(inMemory.dispose);
    expect(inMemory.lastingStorage).toBe(false);
    const inFile = await openEvoluNode({ appName: 'lasting-file', dir: testDir('lasting'), isolated: true }); // its own shared worker, so its own folder
    onTestFinished(inFile.dispose);
    expect(inFile.lastingStorage).toBe(true);
  });

  it('refuses a shared instance on a file in another folder than the shared worker’s, where its database would not go (ADR 163)', async () => {
    const first = await openEvoluNode({ appName: 'shared-first', dir: tmpdir(), memoryOnly: true });
    onTestFinished(first.dispose);
    expect(() => openEvoluNode({ appName: 'shared-file', dir: testDir('shared') })).toThrow(/would go in .*; open it isolated/);
  });

  it('[UI-23] a new account’s phrase is a recovery phrase; one word short, a wrong checksum, or not in the kept form, isn’t', async () => {
    const opened = await openEvoluNode({ appName: 'phrase', dir: tmpdir(), memoryOnly: true });
    onTestFinished(opened.dispose);
    expect([opened.mnemonic.split(' ').length, isRecoveryPhrase(opened.mnemonic)]).toEqual([24, true]);
    const zeros = Array<string>(23).fill('abandon'); // BIP-39's vector for 32 zero bytes: 23 × "abandon", then "art"
    expect(isRecoveryPhrase([...zeros, 'art'].join(' '))).toBe(true);
    expect(isRecoveryPhrase(zeros.join(' '))).toBe(false);
    expect(isRecoveryPhrase([...zeros, 'abandon'].join(' '))).toBe(false); // the checksum
    expect(isRecoveryPhrase([...zeros, 'art'].join(' ').toUpperCase())).toBe(false); // core's `normalizePhrase` makes the kept form
  });
});
