import fc from 'fast-check';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { readRelay, relayProblem, setRelay } from './relay';

describe('this device’s relay ([SYNC-19], ADR 137 decision 2)', () => {
  it('[SYNC-19] takes a wss:// address with a host, or ws:// to this machine', () => {
    for (const ok of ['wss://sync.example.com', 'wss://sync.example.com:8443/relay', ' wss://sync.example.com ', 'ws://localhost:4000', 'ws://127.0.0.1:4000']) {
      expect(relayProblem(ok), ok).toBeNull();
    }
  });

  it('[SYNC-19] refuses anything else, with the reason: no query, fragment or user, since the app adds the owner id (B-18)', () => {
    expect(relayProblem('sync.example.com')).toMatch(/wss:\/\/sync.example.com/);
    expect(relayProblem('https://sync.example.com')).toMatch(/starts with wss/);
    expect(relayProblem('ws://sync.example.com')).toMatch(/needs wss/);
    expect(relayProblem('ws://[::1]:4000')).toMatch(/needs wss/); // a CSP source can't name it (review F2)
    for (const text of ['wss://sync.example.com?ownerId=x', 'wss://sync.example.com?', 'wss://sync.example.com/#top', 'wss://sync.example.com/sync=1', 'wss://me@sync.example.com', 'wss://me:pw@sync.example.com']) {
      expect(relayProblem(text), text).toMatch(/no \?, #, = or user/);
    }
  });

  it('[SYNC-19] none set: local-only; setting one keeps it trimmed, clearing it goes back to none', async () => {
    const local = createMemoryLocalState();
    expect(await readRelay(local)).toBeUndefined();
    expect(await setRelay(local, ' wss://sync.example.com ')).toBe('wss://sync.example.com');
    expect(await readRelay(local)).toBe('wss://sync.example.com');
    await expect(setRelay(local, 'ws://sync.example.com')).rejects.toThrow(/needs wss/);
    expect(await readRelay(local)).toBe('wss://sync.example.com'); // a refused one changes nothing
    expect(await setRelay(local, null)).toBeNull();
    expect(await readRelay(local)).toBeUndefined();
  });

  it('[SYNC-19] whatever is stored, the reader never throws and reads only what the check takes (lesson 6)', async () => {
    await fc.assert(fc.asyncProperty(fc.oneof(fc.string(), fc.webUrl(), fc.anything()), async (stored) => {
      const read = await readRelay(createMemoryLocalState({ relay: stored }));
      expect(read === undefined || (typeof stored === 'string' && read === stored.trim() && relayProblem(stored) === null)).toBe(true);
    }), { numRuns: 300 });
  });
});
