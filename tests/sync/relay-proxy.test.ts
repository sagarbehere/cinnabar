import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { relayProxy, type RelayProxy } from './relay-proxy';
import { gitLines } from '../../scripts/lib/git';
import { relayUrlOf } from './relay';

// The proxy in front of the test relay (ADR 162), against a stand-in relay that takes its time to accept.
const UPGRADE_DELAY_MS = 150;

let proxy: RelayProxy | undefined;
let server: Server | undefined;
afterEach(async () => {
  await proxy?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
});

/** A relay that accepts a connection after `UPGRADE_DELAY_MS` and counts the ones it holds open. */
async function slowRelay(): Promise<{ url: string; open: () => number }> {
  const wss = new WebSocketServer({ noServer: true });
  server = createServer();
  server.on('upgrade', (request, socket: Socket, head) =>
    setTimeout(() => wss.handleUpgrade(request, socket, head, () => {}), UPGRADE_DELAY_MS),
  );
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
    open: () => [...wss.clients].filter((c) => c.readyState === WebSocket.OPEN).length,
  };
}

describe('the relay proxy (ADR 162, review F2 of b15cac8)', () => {
  it('a cut while the relay’s side still connects ends that connection too: the client never opens, the relay keeps none', async () => {
    const relay = await slowRelay();
    proxy = await relayProxy(relay.url);
    const client = new WebSocket(`${proxy.url}?ownerId=x`);
    client.on('error', () => {}); // refused: the very thing the cut makes
    const opened = new Promise<boolean>((resolve) => {
      client.once('open', () => resolve(true));
      client.once('close', () => resolve(false));
    });
    await new Promise((resolve) => setTimeout(resolve, UPGRADE_DELAY_MS / 3));
    proxy.cut();
    expect(await opened).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, UPGRADE_DELAY_MS));
    expect(relay.open()).toBe(0);
  });

  it('[SYNC-24] a stall keeps the connection open but passes nothing on it, either way; a new connection passes (ADR 189)', async () => {
    const echo = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    echo.on('connection', (ws) => ws.on('message', (data, binary) => ws.send(data, { binary })));
    await new Promise((resolve) => echo.once('listening', resolve));
    proxy = await relayProxy(`ws://127.0.0.1:${(echo.address() as AddressInfo).port}`);
    const connect = async () => {
      const ws = new WebSocket(`${proxy!.url}?ownerId=x`);
      await new Promise((resolve) => ws.once('open', resolve));
      return ws;
    };
    const answered = (ws: WebSocket) =>
      new Promise<boolean>((resolve) => {
        ws.once('message', () => resolve(true));
        setTimeout(() => resolve(false), 300);
        ws.send('ping');
      });
    const first = await connect();
    expect(await answered(first)).toBe(true);
    proxy.stall();
    expect(await answered(first)).toBe(false);
    expect(first.readyState).toBe(WebSocket.OPEN); // no close: nothing tells the client
    const second = await connect();
    expect(await answered(second)).toBe(true);
    expect(proxy.accepted()).toBe(2);
    for (const ws of [first, second]) ws.terminate();
    await new Promise((resolve) => echo.close(resolve));
  });
});

describe('where the proxy reaches the test relay (2026-11-13)', () => {
  it('a server bound to 127.0.0.1 on the relay’s port, as another test’s can be, doesn’t take the relay’s connections', async () => {
    const answer = (who: string) => createServer((_q, r) => r.end(who));
    const relayLike = answer('relay'); // every interface, as `createRelay` listens
    await new Promise<void>((done) => relayLike.listen(0, () => done())); // listens-everywhere: the relay's stand-in
    const { port } = relayLike.address() as AddressInfo;
    const other = answer('another test'); // macOS lets it bind the same port on 127.0.0.1, and it wins that address
    // Linux refuses that bind (the collision can't happen there): what is checked then is the relay's answer alone
    const collides = await new Promise<boolean>((done) =>
      other.once('error', () => done(false)).listen(port, '127.0.0.1', () => done(true)),
    );
    try {
      if (collides) expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('another test');
      expect(await (await fetch(relayUrlOf(port).replace('ws:', 'http:'))).text()).toBe('relay');
    } finally {
      await Promise.all([relayLike, ...(collides ? [other] : [])].map((s) => new Promise((done) => s.close(done))));
    }
  });
});

/** A test server's `listen` line binds `127.0.0.1` alone, or says why it listens everywhere (as the relay's stand-in does). */
export const bindsLoopbackOnly = (line: string): boolean =>
  line.includes("'127.0.0.1'") || line.includes('// listens-everywhere:');

describe('every test server binds 127.0.0.1 alone, so [::1] reaches only the relay (review F1 of 5de4084)', () => {
  it('what the check catches and lets through', () => {
    expect(
      [
        "server.listen(0, '127.0.0.1', resolve)",
        "other.listen(port, '127.0.0.1', () => done(true))",
        'relayLike.listen(0, () => done()); // listens-everywhere: why',
      ].map(bindsLoopbackOnly),
    ).toEqual([true, true, true]);
    expect(
      [
        'server.listen(0)',
        "server.listen(0, 'localhost')",
        "server.listen(0, '::1', ok)",
        'server.listen(0, () => done())',
      ].map(bindsLoopbackOnly),
    ).toEqual([false, false, false, false]);
  });

  it('each listen in tests/ binds 127.0.0.1, or says why not', () => {
    const lines = gitLines(['grep', '-n', '-F', '.listen(', '--', 'tests']);
    expect(lines.length).toBeGreaterThan(5); // the search finds them
    // This check's search, and its examples: a quoted item of this file, each on a line of its own once formatted.
    const own = (l: string) =>
      l.includes('bindsLoopbackOnly') ||
      l.includes('gitLines(') ||
      /^tests\/sync\/relay-proxy\.test\.ts:\d+:\s*['"]/.test(l);
    expect(lines.filter((l) => !own(l) && !bindsLoopbackOnly(l))).toEqual([]);
  });
});
