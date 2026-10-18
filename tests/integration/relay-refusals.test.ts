import { createAppOwner, createOwnerSecret, createRandomBytes } from '@evolu/common';
import http, { createServer, type Server } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { gateEveryServer, gateUpgrades } from '../../infra/relay/refusals';
import { relaySettings, upgradeCheck } from '../../infra/relay/settings';

// [SYNC-20] B-15: the relay's refusals as a proxy reads them: whole responses, then a graceful end, before Evolu's handler.

const ownerId = () => createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;
let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

/** A server gated as the relay is, whose own upgrade listener (standing in for Evolu's) answers 101 and records the call. */
async function relayLike(admitted: string) {
  const reached: string[] = [];
  server = createServer();
  gateUpgrades(server, upgradeCheck(relaySettings({ CINNABAR_RELAY_OWNERS: admitted })));
  server.on('upgrade', (request, socket) => {
    reached.push(request.url ?? '');
    socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n');
  });
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
  const port = (server.address() as AddressInfo).port;
  /** The raw bytes the server sends to a WebSocket upgrade of `path`, read until it ends the connection. */
  const upgrade = (path: string) => new Promise<{ text: string; ended: boolean }>((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
    });
    let text = '';
    socket.on('data', (chunk) => (text += String(chunk)));
    socket.on('end', () => resolve({ text, ended: true })); // the server's FIN: a graceful end, not a reset
    socket.on('error', reject);
  });
  return { reached, upgrade };
}

describe('the relay’s refusals (B-15)', () => {
  it('[SYNC-20] an owner not listed gets a complete 401, ended gracefully, and never reaches the relay’s handler', async () => {
    const t = await relayLike(ownerId());
    expect(await t.upgrade(`/?ownerId=${ownerId()}`)).toEqual({ text: 'HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n', ended: true });
    expect(t.reached).toEqual([]);
  });

  it('[SYNC-20] no owner id, or one that doesn’t read, gets a complete 400', async () => {
    const t = await relayLike(ownerId());
    for (const path of ['/', '/?ownerId=x', '/?other=1']) {
      expect((await t.upgrade(path)).text).toBe('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    }
    expect(t.reached).toEqual([]);
  });

  it('[SYNC-20] an admitted owner goes on to the relay’s handler, as before', async () => {
    const admitted = ownerId();
    const t = await relayLike(admitted);
    expect((await t.upgrade(`/?ownerId=${admitted}`)).text).toMatch(/^HTTP\/1\.1 101 /);
    expect(t.reached).toEqual([`/?ownerId=${admitted}`]);
  });

  it('[SYNC-20] every server made afterwards is gated, through `import { createServer }` too, as Evolu makes its own', async () => {
    const original = http.createServer;
    try {
      gateEveryServer(() => 401);
      expect(createServer).not.toBe(original); // the named import sees the gated one (`syncBuiltinESMExports`)
      server = createServer();
      server.on('upgrade', () => { throw new Error('reached the relay’s handler'); });
      await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
      const port = (server.address() as AddressInfo).port;
      const text = await new Promise<string>((resolve) => {
        const socket = connect(port, '127.0.0.1', () => socket.write('GET / HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'));
        let got = '';
        socket.on('data', (chunk) => (got += String(chunk)));
        socket.on('end', () => resolve(got));
      });
      expect(text).toMatch(/^HTTP\/1\.1 401 Unauthorized\r\n/);
    } finally {
      http.createServer = original;
      syncBuiltinESMExports();
    }
  });
});
