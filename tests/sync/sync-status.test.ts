import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { heldTaskCount } from '../../packages/core/src/account';
import { coreOn } from '../../packages/core/src/testing';
import type { SyncStatus } from '../../packages/storage/src/adapter';
import { openEvoluNode } from '../../packages/storage/src/evolu/node';
import type { OpenedEvolu } from '../../packages/storage/src/evolu/open';
import { replicaTimeoutMs } from '../../scripts/lib/load-limits';
import { startTestRelay, type TestRelay } from './relay';

// [UI-76] ADR 143: the status a real Evolu replica reports, through a real relay, one that's gone, and one that refuses.

const POLL_MS = 20;
const WAIT_MS = replicaTimeoutMs() - 5_000; // under the test's timeout, so a status never reached names itself (R-369)
/** Longer than a connected replica takes to receive a change through the test relay (the harness's own quiet window is 100 ms). */
const QUIET_MS = 500;
let relay: TestRelay | undefined;
let refusing: Server | undefined;
let replica: OpenedEvolu | undefined;
let other: OpenedEvolu | undefined;
afterEach(async () => {
  await replica?.dispose();
  await other?.dispose();
  await relay?.close();
  await new Promise<void>((done) => (refusing ? refusing.close(() => done()) : done()));
  [replica, other, relay, refusing] = [undefined, undefined, undefined, undefined];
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
  it('[UI-76] [SYNC-24] none before it syncs; synced, up to date since it last became so, which an edit moves on; lost since the relay went (ADR 194)', async () => {
    relay = await startTestRelay();
    const { opened, seen, reaches } = await watched('relay');
    expect(seen[0]).toEqual({ state: 'none' });
    const before = Date.now();
    opened.syncThrough(relay.url);
    const sinceOf = (s: SyncStatus | undefined) => (s?.state === 'synced' ? s.upToDateSince : null);
    const first = sinceOf(await reaches('synced'))!;
    expect(first).toBeGreaterThanOrEqual(before);
    await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
    expect(sinceOf(seen.at(-1))).toBe(first); // quiet: still up to date since then. A heartbeat comes only every 30 s: that a later frame doesn't move it is storage's unit test (review F2 of a874692)
    const edited = Date.now();
    await coreOn(opened.adapter, { device: 'relay' }).task({ title: 'Sent to the relay' });
    const deadline = Date.now() + WAIT_MS;
    while ((sinceOf(seen.at(-1)) ?? 0) < edited) {
      if (Date.now() > deadline)
        throw new Error(`no newer synced status within ${WAIT_MS} ms: ${JSON.stringify(seen)}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    const gone = Date.now();
    await relay.close();
    relay = undefined;
    const lost = await reaches('lost');
    expect(lost.state === 'lost' && lost.since).toBeGreaterThanOrEqual(gone);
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

  it('[UI-78] a change made while the connection is closed stays here, and reaches another device once it reopens (ADR 145)', async () => {
    relay = await startTestRelay();
    const { opened: paused, reaches } = await watched('paused');
    other = await openEvoluNode({
      appName: 'status-other',
      dir: tmpdir(),
      memoryOnly: true,
      isolated: true,
      mnemonic: paused.mnemonic,
    });
    other.syncThrough(relay.url);
    const stop = paused.syncThrough(relay.url);
    await reaches('synced');
    stop();
    await reaches('none');
    await coreOn(paused.adapter, { device: 'paused' }).task({ title: 'Written while paused' });
    const elsewhere = coreOn(other.adapter, { device: 'other' });
    const arrived = async () => (await heldTaskCount(elsewhere.ctx)) > 0; // the other device starts with none
    await new Promise((resolve) => setTimeout(resolve, QUIET_MS)); // time enough for it to sync, were it connected
    expect(await arrived()).toBe(false);
    paused.syncThrough(relay.url);
    const deadline = Date.now() + WAIT_MS;
    while (!(await arrived())) {
      if (Date.now() > deadline) throw new Error(`the change didn't arrive within ${WAIT_MS} ms of resuming`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  });

  it('[UI-76] a relay that refuses the account reads as lost, like one that isn’t there (ADR 142)', async () => {
    refusing = createServer();
    refusing.on('upgrade', (_request, socket) =>
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'),
    );
    await new Promise<void>((done) => refusing?.listen(0, '127.0.0.1', () => done()));
    const { opened, reaches } = await watched('refused');
    opened.syncThrough(`ws://127.0.0.1:${(refusing.address() as AddressInfo).port}`);
    expect(await reaches('lost')).toMatchObject({ state: 'lost' });
  });
});
