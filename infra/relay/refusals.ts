// [SYNC-20] B-15: the relay's refusals, answered so they reach the client through a proxy as sent. Evolu's relay
// (`@evolu/nodejs` 4.3.4, `respondAndDestroy`) writes a bare status line and destroys the socket; through the
// Cloudflare tunnel about one refusal in three then reached the client as a 5xx, so a client couldn't tell
// "refused" from "relay down". Here every upgrade is checked first, answered with a complete response (its
// headers, then a graceful end), and only an admitted one reaches Evolu's handler, which checks again.
import http, { STATUS_CODES, type IncomingMessage } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import type { Duplex } from 'node:stream';

/** Why an upgrade to `url` is refused (400: no owner id, 401: not admitted), or null to let it through. */
export type UpgradeCheck = (url: string | undefined) => 400 | 401 | null;

/** A refusal as a complete HTTP response: a proxy reads it whole and passes it on, rather than calling the relay broken. */
export const refusalResponse = (status: 400 | 401): string =>
  `HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`;

type UpgradeListener = (request: IncomingMessage, socket: Duplex, head: Buffer) => void;

/** Puts `check` in front of every `upgrade` listener `server` is given from now on. */
export function gateUpgrades(server: http.Server, check: UpgradeCheck): void {
  type Listen = (event: string, listener: (...args: never[]) => void) => http.Server;
  const on = server.on.bind(server) as Listen; // one signature for every event: `server.on`'s overloads are by name
  server.on = ((event, listener) => {
    if (event !== 'upgrade') return on(event, listener);
    const evolu = listener as unknown as UpgradeListener;
    return on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const refused = check(request.url);
      if (refused === null) evolu(request, socket, head);
      else socket.end(refusalResponse(refused));
    });
  }) as Listen as typeof server.on;
}

/**
 * Gates every HTTP server made from now on (`gateUpgrades`): Evolu makes its own inside `createRelay` and keeps it,
 * so this is the one place to reach it. `syncBuiltinESMExports` carries the change to `import { createServer }`.
 */
export function gateEveryServer(check: UpgradeCheck): void {
  const createServer = http.createServer;
  http.createServer = ((...args: Parameters<typeof http.createServer>) => {
    const server = createServer(...args);
    gateUpgrades(server, check);
    return server;
  }) as typeof http.createServer;
  syncBuiltinESMExports();
}
