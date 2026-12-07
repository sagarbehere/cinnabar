// [AGENT-37] ADR 250 decision 21, the spike's §5: a 2025-era client (the MCP revision 2025-11-25, which Hermes speaks) is
// served in a session of its own, so the service remembers what the client said it can do (asking the person, [AGENT-30]).
// A session is bound to the token that opened it: another token's request on it answers as an unknown session, so a
// session id tells another token nothing. Sessions are few (8 a token, 64 in all) and short-lived (30 minutes idle); one
// closes when its token is removed or changed, and when the service stops.
import { WebStandardStreamableHTTPServerTransport, type AuthInfo, type McpServer } from '@modelcontextprotocol/server';
import { sameJson } from '@cinnabar/core';
import { randomUUID } from 'node:crypto';
import type { TokenEntry } from './settings';

/** [AGENT-37] The most open sessions a token may hold; a new one past it closes that token's longest idle. */
const SESSIONS_PER_TOKEN = 8;
/** [AGENT-37] The most open sessions in all; past it a new one is refused, never closing another token's. */
const SESSIONS_IN_ALL = 64;
/** [AGENT-37] How long a session may sit unused before it is closed. */
const SESSION_IDLE_MS = 30 * 60 * 1000;

interface Session {
  token: TokenEntry;
  transport: WebStandardStreamableHTTPServerTransport;
  server: McpServer;
  lastUsed: number;
}

/** [AGENT-37] What the session route needs: the server for a token, the time, and who a request is. */
export interface SessionOptions {
  serverFor: (token: TokenEntry) => McpServer;
  now: () => number;
}

/** [AGENT-37] Whether two readings of a token's entry are the same token as it was: a change closes its sessions. */
const sameToken = (a: TokenEntry, b: TokenEntry) => sameJson(a, b);

/** A JSON-RPC error answer, as the transport gives its own. */
const jsonError = (status: number, message: string) =>
  new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** The request opens a session: a 2025-era `initialize`. */
const isInitialize = (body: unknown) =>
  !Array.isArray(body) && (body as { method?: unknown } | null)?.method === 'initialize';

/** [AGENT-37] The session route: each legacy request answered in its session, opening one on `initialize`. */
export function createSessions(o: SessionOptions) {
  const sessions = new Map<string, Session>();

  const close = async (id: string) => {
    const s = sessions.get(id);
    if (!s) return;
    sessions.delete(id);
    await s.transport.close();
    await s.server.close();
  };

  /** Closes every session idle past its time, or whose token is gone from `tokens` or changed there. */
  const sweep = async (tokens: readonly TokenEntry[]) => {
    const now = o.now();
    for (const [id, s] of [...sessions]) {
      const current = tokens.find((t) => t.id === s.token.id);
      if (now - s.lastUsed > SESSION_IDLE_MS || !current || current.removed !== null || !sameToken(current, s.token))
        await close(id);
    }
  };

  const open = async (request: Request, token: TokenEntry, body: unknown, authInfo: AuthInfo): Promise<Response> => {
    if (sessions.size >= SESSIONS_IN_ALL)
      return jsonError(503, 'The agent holds as many sessions as it can: try again later.');
    const own = [...sessions]
      .filter(([, s]) => s.token.id === token.id)
      .sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
    if (own.length >= SESSIONS_PER_TOKEN) await close(own[0]![0]);
    const server = o.serverFor(token);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => void sessions.set(id, { token, transport, server, lastUsed: o.now() }),
      onsessionclosed: (id) => void sessions.delete(id),
    });
    await server.connect(transport);
    return transport.handleRequest(request, { parsedBody: body, authInfo });
  };

  return {
    /**
     * [AGENT-37] A legacy request of `token` (its access already checked; `tokens` the settings' now): in its session, a
     * new one for an `initialize`, else an unknown session (404), as is another token's.
     */
    handle: async (
      request: Request,
      o2: { token: TokenEntry; tokens: readonly TokenEntry[]; body: unknown; authInfo: AuthInfo },
    ): Promise<Response> => {
      await sweep(o2.tokens);
      const id = request.headers.get('mcp-session-id');
      if (id === null) {
        if (isInitialize(o2.body)) return open(request, o2.token, o2.body, o2.authInfo);
        return jsonError(400, 'A 2025-era client opens a session with initialize first.');
      }
      const s = sessions.get(id);
      if (!s || s.token.id !== o2.token.id) return jsonError(404, 'Session not found.');
      s.lastUsed = o.now();
      return s.transport.handleRequest(request, { parsedBody: o2.body, authInfo: o2.authInfo });
    },
    /** How many sessions are open, for the tests and the diagnostic lines. */
    count: () => sessions.size,
    /** [AGENT-37] Closes every session: the service stops. */
    closeAll: async () => {
      for (const id of [...sessions.keys()]) await close(id);
    },
  };
}
