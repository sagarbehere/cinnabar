import { tmpdir } from 'node:os';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testDir } from '../../../../tests/setup/test-dir';
import { createRun } from '@evolu/common';
import type { SyncStatus } from '../adapter';
import { LOCAL_SCHEMA } from '../schema';
import { createNodeEvoluDeps, openEvoluNode } from './node';
import { isRecoveryPhrase, openEvolu } from './open';

describe('opening Evolu', () => {
  it('[UI-113] a ping answers with the instant the database ran it, by the clock, each time afresh', async () => {
    const opened = await openEvoluNode({ appName: 'ping', dir: tmpdir(), memoryOnly: true });
    onTestFinished(opened.dispose);
    const before = Date.now();
    const first = await opened.ping();
    const second = await opened.ping();
    expect(first).toBeGreaterThanOrEqual(before - 1);
    expect(first).toBeLessThanOrEqual(Date.now() + 1);
    expect(second).toBeGreaterThanOrEqual(first); // a query of its own, run again, not answered from the first
  });

  it('[UI-73] says whether the data lasts once the database closes: not in memory, yes in a file', async () => {
    const inMemory = await openEvoluNode({ appName: 'lasting-memory', dir: tmpdir(), memoryOnly: true });
    onTestFinished(inMemory.dispose);
    expect(inMemory.lastingStorage).toBe(false);
    const inFile = await openEvoluNode({ appName: 'lasting-file', dir: testDir('lasting'), isolated: true }); // its own shared worker, so its own folder
    onTestFinished(inFile.dispose);
    expect(inFile.lastingStorage).toBe(true);
    // Evolu 8.26 opens the database at its first use: a read now, so its file isn't made after the folder is removed (ADR 163)
    await inFile.adapter.query({ sql: 'SELECT 1 AS n', params: [] });
  });

  it('[AGENT-45] a local table opened again by a version that added a column gains it, its older rows reading it as none', async () => {
    const dir = testDir('local-column');
    const first = await openEvoluNode({ appName: 'local-column', dir, isolated: true });
    await first.adapter.mutate([
      {
        type: 'upsert',
        table: '_agent_done',
        id: first.adapter.createId(),
        values: { token: 'tok', at: 'a', tasks: 2 },
      },
    ]);
    await first.dispose();
    // as `bytes` was added to an installation's existing table: Evolu adds a column its schema names on every open
    const later = { _agent_done: { ...LOCAL_SCHEMA._agent_done, later: 'integer' as const } };
    const again = await openEvoluNode({
      appName: 'local-column',
      dir,
      isolated: true,
      mnemonic: first.mnemonic,
      newerSchema: later,
    });
    onTestFinished(again.dispose);
    const read = await again.adapter.query({ sql: 'SELECT at, tasks, later FROM _agent_done', params: [] });
    expect(read).toEqual([{ at: 'a', tasks: 2, later: null }]);
  });

  it('refuses a shared instance on a file in another folder than the shared worker’s, where its database would not go (ADR 163)', async () => {
    const first = await openEvoluNode({ appName: 'shared-first', dir: tmpdir(), memoryOnly: true });
    onTestFinished(first.dispose);
    expect(() => openEvoluNode({ appName: 'shared-file', dir: testDir('shared') })).toThrow(
      /would go in .*; open it isolated/,
    );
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

  it('[SYNC-24] [UI-76] a database closed hears no more of the window’s sync state, and what the window asks of it does nothing (R-296, R-305)', async () => {
    const deps = createNodeEvoluDeps(tmpdir(), { isolated: true }); // a window's (`openEvoluWeb`): it outlives the database
    onTestFinished(() => deps[Symbol.dispose]());
    const live = new Set<() => void>(); // the listeners on the window's sync state
    const syncState: typeof deps.syncState = {
      ...deps.syncState,
      subscribe: (listener) => {
        live.add(listener);
        const stop = deps.syncState.subscribe(listener);
        return () => (live.delete(listener), stop());
      },
    };
    const opened = await openEvolu(createRun({ ...deps, syncState }), {
      appName: 'closed-window',
      memoryOnly: true,
      faults: { onFault: () => undefined, onError: () => undefined },
    });
    const statuses: SyncStatus[] = [];
    opened.watchSyncStatus((status) => statuses.push(status)); // as the app's sync status does, never stopping it
    expect([live.size, statuses.length]).toEqual([3, 1]); // the refusals forwarded, the adapter’s, the status

    await opened.dispose();
    expect(live.size).toBe(0);
    opened.syncThrough('ws://127.0.0.1:9')();
    opened.watchSyncStatus((status) => statuses.push(status));
    expect([live.size, statuses.length]).toEqual([0, 1]);
  });
});
