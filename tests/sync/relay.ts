// An Evolu relay inside the test process (ADR 049, decision 4): the same protocol and storage
// functions the real relay runs, from @evolu/common, behind a `ws` WebSocket server on a random
// localhost port. Adapted from @evolu/nodejs's createRelay (MIT, github.com/evoluhq/evolu), without
// an allowlist, quotas and pings, though a connection must name an owner as the real relay asks
// ([SYNC-15]); and with `hold()`: replies and broadcasts wait until `release()`, so writes made
// meanwhile on several replicas are concurrent.
import { createRandom, createRelation, createRun, createSqlite, Name, Uint8Array as EvoluBytes } from '@evolu/common';
import {
  applyProtocolMessageAsRelay, createBaseSqliteStorageTables, createRelaySqliteStorage, createRelayStorageTables, parseOwnerIdFromOwnerWebSocketTransportUrl,
  type ProtocolMessage,
} from '@evolu/common/local-first';
import { timingSafeEqual } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { createNodeSqliteDriver } from '../../packages/storage/src/evolu/node';
import { installPolyfills } from '@evolu/common/polyfills';

// [SYNC-16] Before any Evolu code, as the real relay does (`infra/relay/relay.ts`): a test that runs only the relay
// (the browser chaos test) has no replica in Node to install them.
installPolyfills();

export interface TestRelay {
  /** `ws://localhost:<port>`: each replica syncs through it (`syncThrough`). */
  url: string;
  /** Holds every reply and broadcast until `release()`. */
  hold: () => void;
  /** Sends what was held, in order. */
  release: () => void;
  /** Nothing held, nothing being processed, and no message received or sent for `ms`. */
  quiet: (ms: number) => boolean;
  /** What went wrong handling frames since the last call, for the harness to fail the test with (ADR 097: never a floating rejection). */
  takeErrors: () => string[];
  close: () => Promise<void>;
}

export async function startTestRelay(): Promise<TestRelay> {
  const dir = mkdtempSync(join(tmpdir(), 'relay-'));
  const run = createRun({
    createSqliteDriver: createNodeSqliteDriver(dir),
    random: createRandom(),
    timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && timingSafeEqual(a, b),
  });
  const sqlite = await run.ok(createSqlite(Name.orThrow('relay'), { mode: 'memory' }));
  const deps = { ...run.deps, sqlite };
  createBaseSqliteStorageTables(deps);
  createRelayStorageTables(deps);
  const storage = createRelaySqliteStorage(deps)({ isOwnerWithinQuota: () => true });
  const relayRun = run.create({ storage });

  let held: (() => void)[] | null = null;
  let inFlight = 0;
  let lastActivity = Date.now();
  const errors: string[] = [];
  const send = (ws: WebSocket, message: ProtocolMessage | Uint8Array) => {
    const go = () => {
      lastActivity = Date.now();
      if (ws.readyState === WebSocket.OPEN) ws.send(message, { binary: true });
    };
    if (held) held.push(go);
    else go();
  };

  const server: Server = createServer();
  const wss = new WebSocketServer({
    server,
    verifyClient: ({ req }, done) => {
      const named = parseOwnerIdFromOwnerWebSocketTransportUrl(req.url ?? '') !== null;
      if (!named) errors.push(`relay: a connection that names no owner (${req.url ?? ''}), which the real relay answers 400`);
      done(named, 400);
    },
  });
  const owners = createRelation<string, WebSocket>();
  wss.on('connection', (ws) => {
    const options = {
      subscribe: (ownerId: string) => owners.add(ownerId, ws),
      unsubscribe: (ownerId: string) => owners.remove(ownerId, ws),
      broadcast: (ownerId: string, message: ProtocolMessage) => {
        for (const other of owners.iterateB(ownerId)) if (other !== ws) send(other, message);
      },
    };
    ws.on('message', (message) => {
      lastActivity = Date.now();
      if (!EvoluBytes.is(message)) {
        errors.push('relay: a frame that isn’t binary'); // Evolu sends only binary
        return;
      }
      inFlight++;
      relayRun(applyProtocolMessageAsRelay(message, options))
        .then((response) => {
          if (response.ok) send(ws, response.value.message);
          else errors.push(`relay: ${JSON.stringify(response.error)}`);
        })
        .catch((error: unknown) => errors.push(`relay: ${String(error)}`))
        .finally(() => inFlight--);
    });
    ws.on('close', () => owners.removeByB(ws));
  });
  server.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `ws://localhost:${port}`,
    hold: () => {
      held ??= [];
    },
    release: () => {
      const queued = held ?? [];
      held = null;
      for (const go of queued) go();
    },
    quiet: (ms) => held === null && inFlight === 0 && Date.now() - lastActivity >= ms,
    takeErrors: () => errors.splice(0),
    close: async () => {
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => server.close(() => resolve())));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
