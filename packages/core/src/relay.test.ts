import fc from 'fast-check';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { connectionFor, readSync, relayProblem, setRelay, setSyncPaused } from './relay';

describe('this device’s relay ([SYNC-19], ADR 137 decision 2)', () => {
  it('[SYNC-19] takes a wss:// address with a host, or ws:// to this machine', () => {
    for (const ok of [
      'wss://sync.example.com',
      'wss://sync.example.com:8443/relay',
      ' wss://sync.example.com ',
      'ws://localhost:4000',
      'ws://127.0.0.1:4000',
    ]) {
      expect(relayProblem(ok), ok).toBeNull();
    }
  });

  it("[SYNC-19] refuses a host name, port or path the sync engine can't use: one made the app throw at start-up (review F1 of b12ced5)", () => {
    for (const text of [
      'wss://sync.example.com:0',
      'ws://localhost:0',
      'wss://a..example.com',
      'wss://.example.com',
      `wss://${'a'.repeat(64)}.example.com`,
      'wss://sync.example.com/a|b',
      'wss://sync.example.com/[x]',
      'wss://sync.example.com/%zz',
      'wss://sync.example.com/a%2',
    ]) {
      expect(relayProblem(text), text).toMatch(/sync engine can’t use/);
    }
    expect(relayProblem(`wss://${'a'.repeat(63)}.example.com/relay%20one`)).toBeNull();
  });

  it('[SYNC-19] refuses anything else, with the reason: no query, fragment or user, since the app adds the owner id (B-18)', () => {
    expect(relayProblem('sync.example.com')).toMatch(/wss:\/\/sync.example.com/);
    expect(relayProblem('https://sync.example.com')).toMatch(/starts with wss/);
    expect(relayProblem('ws://sync.example.com')).toMatch(/needs wss/);
    expect(relayProblem('ws://[::1]:4000')).toMatch(/needs wss/); // a CSP source can't name it (review F2)
    for (const text of [
      'wss://sync.example.com?ownerId=x',
      'wss://sync.example.com?',
      'wss://sync.example.com/#top',
      'wss://sync.example.com/sync=1',
      'wss://me@sync.example.com',
      'wss://me:pw@sync.example.com',
    ]) {
      expect(relayProblem(text), text).toMatch(/no \?, #, = or user/);
    }
  });

  it('[SYNC-19] [UI-23] none set: local-only; setting one keeps it trimmed and unpaused, clearing it goes back to none', async () => {
    const local = createMemoryLocalState();
    expect(await readSync(local)).toBeNull();
    expect(await setRelay(local, ' wss://sync.example.com ')).toBe('wss://sync.example.com');
    expect(await readSync(local)).toEqual({ relay: 'wss://sync.example.com', paused: false });
    await expect(setRelay(local, 'ws://sync.example.com')).rejects.toThrow(/needs wss/);
    expect(await readSync(local)).toEqual({ relay: 'wss://sync.example.com', paused: false }); // a refused one changes nothing
    expect(await setRelay(local, null)).toBeNull();
    expect(await readSync(local)).toBeNull();
  });

  it('[UI-78] [UI-79] [UI-23] the pause is kept with the relay, one value: removing forgets both at once, and starting again begins unpaused (ADR 160)', async () => {
    const local = createMemoryLocalState();
    expect(await setSyncPaused(local, true)).toBeNull(); // nothing to pause: nothing written
    expect(await local.get('sync')).toBeUndefined();
    await setRelay(local, 'wss://sync.example.com');
    expect(await setSyncPaused(local, true)).toEqual({ relay: 'wss://sync.example.com', paused: true });
    expect(await local.get('sync')).toEqual({ relay: 'wss://sync.example.com', paused: true });
    await setRelay(local, null);
    expect(await local.get('sync')).toBeNull();
    await setRelay(local, 'wss://other.example.com');
    expect(await readSync(local)).toEqual({ relay: 'wss://other.example.com', paused: false });
  });

  it('[UI-78] [SYNC-19] a pause in one window as another sets a relay: the relay set stays, the old one never comes back (R-304, review F2 of 90bea0e)', async () => {
    const inner = createMemoryLocalState({ sync: { relay: 'wss://old.example.com', paused: false } });
    let reads = 0;
    let read = () => undefined as void;
    const hasRead = new Promise<void>((resolve) => (read = resolve));
    let go = () => undefined as void;
    const going = new Promise<void>((resolve) => (go = resolve));
    const local = {
      ...inner,
      get: async (key: string) => {
        const value = await inner.get(key);
        if (key === 'sync' && ++reads === 2) {
          // the pause's last read (`updateLocal`'s, then `readSync`'s), before its write
          read();
          await going;
        }
        return value;
      },
    };
    const pausing = setSyncPaused(local, true);
    await hasRead;
    const relaying = setRelay(local, 'wss://new.example.com'); // another window, while the pause holds what it read
    go();
    await Promise.all([pausing, relaying]);
    expect(await readSync(local)).toEqual({ relay: 'wss://new.example.com', paused: false }); // it waited for the pause, then wrote
  });

  it('[UI-78] connects through the relay only while one is set and sync isn’t paused (ADR 167 decision 2)', () => {
    expect(connectionFor(null)).toBeNull();
    expect(connectionFor({ relay: 'wss://sync.example.com', paused: true })).toBeNull();
    expect(connectionFor({ relay: 'wss://sync.example.com', paused: false })).toBe('wss://sync.example.com');
  });

  it('[SYNC-19] [UI-78] a device set up before reads its relay and pause from the old keys until the one value is written, then never again (ADR 160 decision 4)', async () => {
    const local = createMemoryLocalState({ relay: ' wss://sync.example.com ', syncPaused: true });
    expect(await readSync(local)).toEqual({ relay: 'wss://sync.example.com', paused: true });
    expect(await readSync(createMemoryLocalState({ relay: 'wss://sync.example.com', syncPaused: 'yes' }))).toEqual({
      relay: 'wss://sync.example.com',
      paused: false,
    });
    expect(await readSync(createMemoryLocalState({ relay: 'ws://sync.example.com', syncPaused: true }))).toBeNull();
    expect(await setSyncPaused(local, false)).toEqual({ relay: 'wss://sync.example.com', paused: false });
    await setRelay(local, null);
    expect(await readSync(local)).toBeNull(); // the old keys, still on disk, are not read again
  });

  it('[SYNC-19] whatever is stored, the reader never throws and reads only what the check takes (lesson 6)', async () => {
    const stored = fc.oneof(fc.string(), fc.webUrl(), fc.anything());
    await fc.assert(
      fc.asyncProperty(stored, fc.anything(), async (relay, paused) => {
        const read = await readSync(createMemoryLocalState({ sync: { relay, paused } }));
        expect(
          read === null ||
            (typeof relay === 'string' &&
              read.relay === relay.trim() &&
              relayProblem(relay) === null &&
              read.paused === (paused === true)),
        ).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});
