// [SYNC-20] B-15: the relay's refusals, answered so they reach the client through a proxy as sent; and [SYNC-23] its
// version, the one plain request it answers besides Evolu's `/health` (ADR 153). Evolu's relay
// (`@evolu/nodejs` 4.3.4 and 4.4.3, `respondAndDestroy`) writes a bare status line and destroys the socket; through the
// Cloudflare tunnel about one refusal in three then reached the client as a 5xx, so a client couldn't tell
// "refused" from "relay down". Here every upgrade is checked first, answered with a complete response (its
// headers, then a graceful end), and only an admitted one reaches Evolu's handler, which checks again.
import http, { STATUS_CODES, type IncomingMessage, type ServerResponse } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import type { Duplex } from 'node:stream';
import type { EvoluVersion } from './version.ts';

/** Why an upgrade to `url` is refused (400: no owner id, 401: not admitted), or null to let it through. */
export type UpgradeCheck = (url: string | undefined) => 400 | 401 | null;

/** [SYNC-23] The path the relay answers with its Evolu version (ADR 153). */
export const VERSION_PATH = '/version';

/** How long a refused socket may stay half-open after its answer before it is destroyed (the server keeps no timeout on an upgrade). */
export const REFUSED_SOCKET_MS = 10_000;

export interface GateOptions {
  check: UpgradeCheck;
  /** What `GET /version` answers. */
  version: EvoluVersion;
  /** A refused socket's error (the client or the proxy reset it): logged, as Evolu logs its own sockets' errors. */
  log: (message: string, error: unknown) => void;
  /**
   * A server began listening with no upgrade or no request listener gated: the relay's internals changed, and refusals
   * would be Evolu's again, or `/version` would get its 426.
   */
  ungated: () => void;
  refusedSocketMs?: number;
}

/** A refusal as a complete HTTP response: a proxy reads it whole and passes it on, rather than calling the relay broken. */
export const refusalResponse = (status: 400 | 401): string =>
  `HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`;

type UpgradeListener = (request: IncomingMessage, socket: Duplex, head: Buffer) => void;
type RequestListener = (request: IncomingMessage, response: ServerResponse) => void;
type Listen = (event: string | symbol, listener: (...args: never[]) => void) => http.Server;

/** Answers a refused upgrade: its error is logged (Node removed the server's own handler before `upgrade`), then a graceful end, destroyed if the client never closes its side. */
function refuse(socket: Duplex, status: 400 | 401, o: GateOptions): void {
  socket.on('error', (error) => o.log('refused upgrade', error));
  const limit = setTimeout(() => socket.destroy(), o.refusedSocketMs ?? REFUSED_SOCKET_MS);
  socket.once('close', () => clearTimeout(limit));
  socket.end(refusalResponse(status));
}

/** [SYNC-23] Answers `GET` or `HEAD` `/version` with the relay's version and true, or returns false for Evolu's handler. */
function answerVersion(request: IncomingMessage, response: ServerResponse, version: EvoluVersion): boolean {
  if (request.url?.split('?')[0] !== VERSION_PATH || (request.method !== 'GET' && request.method !== 'HEAD'))
    return false;
  const body = JSON.stringify(version);
  response.writeHead(200, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(request.method === 'GET' ? body : undefined);
  return true;
}

/**
 * Puts the check in front of every `upgrade` listener `server` is given from now on, by `on`, `addListener` or
 * `prependListener`, and the version in front of every `request` listener; once it listens, it says whether an upgrade
 * listener and a request listener were gated (`ungated` otherwise).
 */
export function gateUpgrades(server: http.Server, o: GateOptions): void {
  const gated = { upgrade: 0, request: 0 };
  const wrap = (method: 'on' | 'addListener' | 'prependListener') => {
    const original = server[method].bind(server) as Listen; // one signature for every event: the methods' overloads are by name
    server[method] = ((event, listener) => {
      if (event === 'request') {
        gated.request += 1;
        const evolu = listener as unknown as RequestListener;
        return original('request', (request: IncomingMessage, response: ServerResponse) => {
          if (!answerVersion(request, response, o.version)) evolu(request, response);
        });
      }
      if (event !== 'upgrade') return original(event, listener);
      gated.upgrade += 1;
      const evolu = listener as unknown as UpgradeListener;
      return original('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
        const refused = o.check(request.url);
        if (refused === null) evolu(request, socket, head);
        else refuse(socket, refused, o);
      });
    }) as Listen as http.Server['on'];
  };
  wrap('on');
  wrap('addListener');
  wrap('prependListener');
  server.once('listening', () => {
    if (gated.upgrade === 0 || gated.request === 0) o.ungated();
  });
}

/**
 * Gates every HTTP server made from now on (`gateUpgrades`): Evolu makes its own inside `createRelay` and keeps it,
 * so this is the one place to reach it. `syncBuiltinESMExports` carries the change to `import { createServer }`.
 */
export function gateEveryServer(o: GateOptions): void {
  const createServer = http.createServer;
  http.createServer = ((...args: Parameters<typeof http.createServer>) => {
    const server = createServer(...args);
    gateUpgrades(server, o);
    return server;
  }) as typeof http.createServer;
  syncBuiltinESMExports();
}
