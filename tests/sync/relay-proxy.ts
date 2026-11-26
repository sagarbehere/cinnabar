// A WebSocket proxy in front of a relay (ADR 156, ADR 162). It opens the relay's side first, so a refusal (the relay's
// 400 or 401) reaches the client whole, as from the relay itself; then it passes frames both ways. `hold()` keeps the
// relay's replies and broadcasts until `release()`, so writes made meanwhile on several replicas are concurrent;
// `cut()` drops its connections and refuses new ones, as a device that lost its network sees it, and `restore()`
// lets it reconnect. `stall()` leaves the connections open now but passes nothing on them either way, as a connection
// that died without closing (a Mac asleep, a network changed: ADR 185); a new connection passes as before.
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';

export interface RelayProxy {
  /** `ws://127.0.0.1:<port>`: the relay address a replica or a page is given. */
  url: string;
  /** Keeps every frame from the relay until `release()`. */
  hold: () => void;
  /** Sends what was held, in the order it came. */
  release: () => void;
  /** Nothing held, and no frame passed either way for `ms`. */
  quiet: (ms: number) => boolean;
  cut: () => void;
  restore: () => void;
  /** The connections open now pass nothing more, and stay open; new ones pass. */
  stall: () => void;
  /** How many connections the proxy has accepted from clients so far. */
  accepted: () => number;
  close: () => Promise<void>;
}

/** `refused`: a connection the relay answered with an HTTP status instead of opening, with what was asked. */
export async function relayProxy(
  relayUrl: string,
  refused: (status: number, url: string) => void = () => {},
  /** Told each owner a connection through the proxy names, before the relay hears of it (the test relay's gate). */
  admit: (ownerId: string) => void = () => {},
): Promise<RelayProxy> {
  const server = createServer();
  const wss = new WebSocketServer({ noServer: true });
  const open = new Set<WebSocket>();
  let refusing = false;
  let held: (() => void)[] | null = null;
  const stalled = new WeakSet<WebSocket>();
  let accepted = 0;
  let lastActivity = Date.now();

  const pass = (to: WebSocket, data: Buffer, binary: boolean) => {
    if (stalled.has(to)) return; // a dead path: dropped without a word
    lastActivity = Date.now();
    if (to.readyState === WebSocket.OPEN) to.send(data, { binary });
  };

  server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Buffer) => {
    if (refusing) return void socket.destroy();
    lastActivity = Date.now();
    // The page's or the replica's address names its owner (`?ownerId=`); the relay sees the same request.
    const owner = new URL(request.url ?? '', 'ws://proxy').searchParams.get('ownerId');
    if (owner) admit(owner);
    const upstream = new WebSocket(`${relayUrl}${request.url ?? ''}`);
    open.add(upstream); // a cut or a close while it connects ends it too
    upstream.once('unexpected-response', (req, res) => {
      open.delete(upstream);
      refused(res.statusCode ?? 0, request.url ?? '');
      socket.end(
        `HTTP/1.1 ${res.statusCode ?? 502} ${res.statusMessage ?? ''}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );
      req.destroy();
    });
    upstream.once('error', () => (open.delete(upstream), socket.destroy()));
    upstream.once('open', () => {
      if (refusing) return void (upstream.terminate(), socket.destroy()); // cut while it connected: refused, as a new one would be
      wss.handleUpgrade(request, socket, head, (client) => {
        open.add(client);
        accepted++;
        const end = () => {
          for (const s of [client, upstream]) {
            open.delete(s);
            s.terminate();
          }
        };
        client.on('message', (data: Buffer, binary) => pass(upstream, data, binary));
        upstream.on('message', (data: Buffer, binary) => {
          if (held) held.push(() => pass(client, data, binary));
          else pass(client, data, binary);
        });
        for (const s of [client, upstream]) {
          s.on('close', end);
          s.on('error', end); // a dropped connection, the very thing `cut()` makes: both ends close
        }
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
    hold: () => {
      held ??= [];
    },
    release: () => {
      const queued = held ?? [];
      held = null;
      for (const go of queued) go();
    },
    quiet: (ms) => held === null && Date.now() - lastActivity >= ms,
    cut: () => {
      refusing = true;
      for (const s of open) s.terminate();
      open.clear();
    },
    restore: () => void (refusing = false),
    stall: () => {
      for (const s of open) stalled.add(s);
    },
    accepted: () => accepted,
    close: async () => {
      for (const s of open) s.terminate();
      wss.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
