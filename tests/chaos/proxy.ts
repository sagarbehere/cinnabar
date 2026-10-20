// A WebSocket proxy in front of the test relay, one per page (ADR 156): `cut()` drops its connections and
// refuses new ones, as a device that lost its network sees it; `restore()` lets the page reconnect, which
// the app does by itself (Evolu's backoff).
import { createServer } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';

export interface CuttableProxy {
  /** `ws://127.0.0.1:<port>`: the relay address the page is given. */
  url: string;
  cut: () => void;
  restore: () => void;
  close: () => Promise<void>;
}

export async function cuttableProxy(relayUrl: string): Promise<CuttableProxy> {
  const server = createServer();
  const wss = new WebSocketServer({ noServer: true });
  const open = new Set<WebSocket>();
  let refusing = false;
  server.on('upgrade', (request, socket: Socket, head) => {
    if (refusing) return void socket.destroy();
    wss.handleUpgrade(request, socket, head, (client) => {
      // The page's address names its owner (`?ownerId=`); the relay sees the same request.
      const upstream = new WebSocket(`${relayUrl}${request.url ?? ''}`);
      const waiting: [Buffer, boolean][] = [];
      open.add(client).add(upstream);
      const end = () => {
        for (const s of [client, upstream]) {
          open.delete(s);
          s.terminate();
        }
      };
      upstream.on('open', () => waiting.splice(0).forEach(([data, binary]) => upstream.send(data, { binary })));
      client.on('message', (data: Buffer, binary) => (upstream.readyState === WebSocket.OPEN ? upstream.send(data, { binary }) : waiting.push([data, binary])));
      upstream.on('message', (data: Buffer, binary) => client.readyState === WebSocket.OPEN && client.send(data, { binary }));
      for (const s of [client, upstream]) {
        s.on('close', end);
        s.on('error', end); // a dropped connection, the very thing this proxy makes: both ends close
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
    cut: () => {
      refusing = true;
      for (const s of open) s.terminate();
      open.clear();
    },
    restore: () => void (refusing = false),
    close: async () => {
      for (const s of open) s.terminate();
      wss.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
