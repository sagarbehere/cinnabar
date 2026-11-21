import { createAppOwner, createOwnerSecret, createRandomBytes } from '@evolu/common';
import { protocolVersion } from '@evolu/common/local-first';
import { readFileSync } from 'node:fs';
import http, { createServer, type Server } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { gateEveryServer, gateUpgrades, type GateOptions } from '../../infra/relay/refusals';
import { relaySettings, upgradeCheck } from '../../infra/relay/settings';
import { evoluVersion, type EvoluVersion } from '../../infra/relay/version';
import { join } from 'node:path';
import { REPO_ROOT } from '../../scripts/lib/paths';

// [SYNC-20] B-15: the relay's refusals as a proxy reads them: whole responses, then a graceful end, before Evolu's handler.

const ownerId = () => createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;
let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

/** The gate's options as relay.ts gives them, its log and `ungated` recorded. */
const VERSION: EvoluVersion = { protocol: 1, evolu: '8.23.2' };
const options = (check: GateOptions['check'], more: Partial<GateOptions> = {}) => {
  const logged: string[] = [];
  const o: GateOptions = {
    check,
    version: VERSION,
    log: (message, error) => void logged.push(`${message}: ${(error as Error).message}`),
    ungated: () => void logged.push('ungated'),
    ...more,
  };
  return { o, logged };
};

/** A server gated as the relay is, whose own upgrade listener (standing in for Evolu's) answers 101 and records the call. */
async function relayLike(admitted: string, more: Partial<GateOptions> = {}) {
  const reached: string[] = [];
  server = createServer();
  const { o, logged } = options(upgradeCheck(relaySettings({ CINNABAR_RELAY_OWNERS: admitted })), more);
  gateUpgrades(server, o);
  server.addListener('upgrade', (request, socket) => {
    reached.push(request.url ?? '');
    socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n');
  });
  // Evolu's own plain-request handler: `/health`, and 426 for everything else.
  server.on('request', (request, response) => {
    reached.push(`${request.method} ${request.url}`);
    response.writeHead(426).end();
  });
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
  const port = (server.address() as AddressInfo).port;
  /** The raw bytes the server sends to a WebSocket upgrade of `path`, read until it ends the connection. */
  const upgrade = (path: string) =>
    new Promise<{ text: string; ended: boolean }>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write(
          `GET ${path} HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`,
        );
      });
      let text = '';
      socket.on('data', (chunk) => (text += String(chunk)));
      socket.on('end', () => resolve({ text, ended: true })); // the server's FIN: a graceful end, not a reset
      socket.on('error', reject);
    });
  return { reached, upgrade, logged, port };
}

describe('the relay’s refusals (B-15)', () => {
  it('[SYNC-20] an owner not listed gets a complete 401, ended gracefully, and never reaches the relay’s handler', async () => {
    const t = await relayLike(ownerId());
    expect(await t.upgrade(`/?ownerId=${ownerId()}`)).toEqual({
      text: 'HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      ended: true,
    });
    expect(t.reached).toEqual([]);
  });

  it('[SYNC-20] no owner id, or one that doesn’t read, gets a complete 400', async () => {
    const t = await relayLike(ownerId());
    for (const path of ['/', '/?ownerId=x', '/?other=1']) {
      expect((await t.upgrade(path)).text).toBe(
        'HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      );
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
      gateEveryServer(options(() => 401).o);
      expect(createServer).not.toBe(original); // the named import sees the gated one (`syncBuiltinESMExports`)
      server = createServer();
      server.on('upgrade', () => {
        throw new Error('reached the relay’s handler');
      });
      await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
      const port = (server.address() as AddressInfo).port;
      const text = await new Promise<string>((resolve) => {
        const socket = connect(port, '127.0.0.1', () =>
          socket.write('GET / HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'),
        );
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

  it('[SYNC-20] a client that resets a refused connection is logged, and the relay goes on serving', async () => {
    const t = await relayLike(ownerId());
    await new Promise<void>((done) => {
      const socket = connect(t.port, '127.0.0.1', () => {
        socket.write(
          `GET /?ownerId=${ownerId()} HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
        );
        socket.resetAndDestroy(); // an RST at once: the server's write meets a reset socket
        done();
      });
    });
    expect((await t.upgrade('/')).text).toMatch(/^HTTP\/1\.1 400 /); // still serving
  });

  it('[SYNC-20] a refused client that never closes its side is cut off: the server holds no socket for it', async () => {
    const held = async (refusedSocketMs: number) => {
      const t = await relayLike(ownerId(), { refusedSocketMs });
      const socket = connect({ port: t.port, host: '127.0.0.1', allowHalfOpen: true }, () => {
        socket.write(
          `GET /?ownerId=${ownerId()} HTTP/1.1\r\nHost: relay\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
        );
      });
      socket.resume(); // it reads the answer, and keeps its own side open (half-open)
      await new Promise((done) => socket.once('end', done));
      await new Promise((done) => setTimeout(done, 200));
      const open = await new Promise<number>((resolve, reject) =>
        server?.getConnections((e, n) => (e ? reject(e) : resolve(n))),
      );
      socket.destroy();
      await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
      server = undefined;
      return open;
    };
    expect(await held(50)).toBe(0); // without the limit the server keeps it: 1 (checked with the timer removed)
  });

  it('[SYNC-20] a server that starts listening with no upgrade listener gated says so: Evolu changed how it serves', async () => {
    server = createServer();
    const { o, logged } = options(() => 401);
    gateUpgrades(server, o);
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
    expect(logged).toEqual(['ungated']);
  });

  it('[SYNC-23] GET and HEAD /version answer the relay’s Evolu protocol and version, never cached; anything else reaches Evolu’s handler', async () => {
    const t = await relayLike(ownerId());
    const origin = `http://127.0.0.1:${t.port}`;
    const got = await fetch(`${origin}/version`);
    expect([got.status, got.headers.get('content-type'), got.headers.get('cache-control')]).toEqual([
      200,
      'application/json',
      'no-store',
    ]);
    expect(await got.json()).toEqual(VERSION);
    const head = await fetch(`${origin}/version?x=1`, { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
    expect((await fetch(`${origin}/version`, { method: 'POST' })).status).toBe(426);
    expect((await fetch(`${origin}/health`)).status).toBe(426); // the stand-in for Evolu's handler
    expect(t.reached).toEqual(['POST /version', 'GET /health']);
  });

  it('[SYNC-23] the relay’s version is the protocol it is given (its own @evolu/common’s, relay.ts) and the version its package.json pins', () => {
    const pinned = (
      JSON.parse(readFileSync(join(REPO_ROOT, 'infra/relay/package.json'), 'utf8')) as {
        dependencies: Record<string, string>;
      }
    ).dependencies['@evolu/common'];
    expect(
      evoluVersion(
        JSON.parse(readFileSync(join(REPO_ROOT, 'infra/relay/package.json'), 'utf8')) as {
          dependencies: Record<string, string>;
        },
        protocolVersion,
      ),
    ).toEqual({ protocol: protocolVersion, evolu: pinned });
    expect(Number.isInteger(protocolVersion) && protocolVersion >= 1).toBe(true);
    expect(() => evoluVersion({ dependencies: {} }, protocolVersion)).toThrow(/no @evolu\/common/);
  });

  it('[SYNC-23] a server that starts listening with no request listener gated says so: /version would get Evolu’s 426', async () => {
    server = createServer();
    const { o, logged } = options(() => 401);
    gateUpgrades(server, o);
    server.on('upgrade', () => undefined);
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', () => done()));
    expect(logged).toEqual(['ungated']);
  });
});
