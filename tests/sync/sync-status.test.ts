import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import type { SyncStatus } from '../../packages/storage/src/adapter';
import { openEvoluNode } from '../../packages/storage/src/evolu/node';
import type { OpenedEvolu } from '../../packages/storage/src/evolu/open';
import { startTestRelay, type TestRelay } from './relay';

// [UI-76] ADR 143: the status a real Evolu replica reports, through a real relay, one that's gone, and one that refuses.

const POLL_MS = 20;
const WAIT_MS = 10_000;
let relay: TestRelay | undefined;
let refusing: Server | undefined;
let replica: OpenedEvolu | undefined;
afterEach(async () => {
  await replica?.dispose();
  await relay?.close();
  await new Promise<void>((done) => (refusing ? refusing.close(() => done()) : done()));
  [replica, relay, refusing] = [undefined, undefined, undefined];
});

/** A replica, and the statuses it reports from the moment it opens. */
async function watched(name: string) {
  replica = await openEvoluNode({ appName: `status-${name}`, dir: tmpdir(), memoryOnly: true, isolated: true });
  const seen: SyncStatus[] = [];
  replica.watchSyncStatus((status) => seen.push(status));
  const reaches = async (state: SyncStatus['state']) => {
    const deadline = Date.now() + WAIT_MS;
    while (seen.at(-1)?.state !== state) {
      if (Date.now() > deadline) throw new Error(`no ${state} status within ${WAIT_MS} ms: ${JSON.stringify(seen)}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    return seen.at(-1)!;
  };
  return { opened: replica, seen, reaches };
}

describe('the sync status of a real replica', () => {
  it('[UI-76] none before it syncs; synced through a relay, with when; lost once the relay goes, still saying when', async () => {
    relay = await startTestRelay();
    const { opened, seen, reaches } = await watched('relay');
    expect(seen[0]).toEqual({ state: 'none' });
    const before = Date.now();
    opened.syncThrough(relay.url);
    const synced = await reaches('synced');
    expect(synced.state === 'synced' && synced.syncedAt).toBeGreaterThanOrEqual(before);
    await relay.close();
    relay = undefined;
    const lost = await reaches('lost');
    expect(lost).toMatchObject({ state: 'lost', syncedAt: synced.state === 'synced' ? synced.syncedAt : null });
  });

  it('[UI-78] [UI-79] closing the connection stops syncing: nothing syncs the owner until it starts again', async () => {
    relay = await startTestRelay();
    const { opened, reaches } = await watched('pause');
    const stop = opened.syncThrough(relay.url);
    await reaches('synced');
    stop();
    expect(await reaches('none')).toEqual({ state: 'none' });
    opened.syncThrough(relay.url);
    await reaches('synced');
  });

  it('[UI-76] a relay that refuses the account reads as lost, like one that isn’t there (ADR 142)', async () => {
    refusing = createServer();
    refusing.on('upgrade', (_request, socket) => socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'));
    await new Promise<void>((done) => refusing?.listen(0, '127.0.0.1', () => done()));
    const { opened, reaches } = await watched('refused');
    opened.syncThrough(`ws://127.0.0.1:${(refusing.address() as AddressInfo).port}`);
    expect(await reaches('lost')).toMatchObject({ syncedAt: null });
  });
});
