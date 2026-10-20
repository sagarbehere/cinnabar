import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { relayProxy, type RelayProxy } from './relay-proxy';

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
  server.on('upgrade', (request, socket: Socket, head) => setTimeout(() => wss.handleUpgrade(request, socket, head, () => {}), UPGRADE_DELAY_MS));
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return { url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`, open: () => [...wss.clients].filter((c) => c.readyState === WebSocket.OPEN).length };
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
});
