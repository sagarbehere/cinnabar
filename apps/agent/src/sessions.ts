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
  /** A sweep between requests that failed (a session that wouldn't close): reported, never thrown. */
  sweepFailed: (error: unknown) => void;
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

/** [AGENT-37] How often the sessions are swept without a request: a standing stream of a removed token ends within it. */
const SWEEP_EVERY_MS = 60 * 1000;

/** [AGENT-37] The session route: each legacy request answered in its session, opening one on `initialize`. */
export class Sessions {
  private readonly sessions = new Map<string, Session>();
  /** Sessions being opened, by token id: counted against the limits from the start, so two at once can't pass them. */
  private readonly opening = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly o: SessionOptions) {}

  /**
   * [AGENT-37] A legacy request of `call.token` (its access already checked): in its session, a new one for an
   * `initialize`, else an unknown session (404), as is another token's. The service swept the sessions first.
   */
  async handle(request: Request, call: { token: TokenEntry; body: unknown; authInfo: AuthInfo }): Promise<Response> {
    const id = request.headers.get('mcp-session-id');
    if (id === null) {
      if (isInitialize(call.body)) return this.open(request, call);
      return jsonError(400, 'A 2025-era client opens a session with initialize first.');
    }
    const s = this.sessions.get(id);
    if (!s || s.token.id !== call.token.id) return jsonError(404, 'Session not found.');
    s.lastUsed = this.o.now();
    return s.transport.handleRequest(request, { parsedBody: call.body, authInfo: call.authInfo });
  }

  /**
   * [AGENT-37] Whether `handle` takes a request of `token` into a session, rather than refusing it outside one: an
   * `initialize` without a session, or a request in the token's own open session, which it counts as used (a call
   * the service answers itself, refused for its preset, keeps the session open as any request does).
   */
  admit(sessionId: string | null, token: TokenEntry, body: unknown): boolean {
    if (sessionId === null) return isInitialize(body);
    const s = this.sessions.get(sessionId);
    if (!s || s.token.id !== token.id) return false;
    s.lastUsed = this.o.now();
    return true;
  }

  /** [AGENT-37] Closes every session idle past its time, or whose token is gone from `tokens`, removed or changed there. */
  async sweep(tokens: readonly TokenEntry[]): Promise<void> {
    const now = this.o.now();
    for (const [id, s] of [...this.sessions]) {
      const current = tokens.find((t) => t.id === s.token.id);
      if (now - s.lastUsed > SESSION_IDLE_MS || !current || current.removed !== null || !sameToken(current, s.token))
        await this.close(id);
    }
  }

  /** [AGENT-37] Sweeps every minute too, `tokens` read then, so no session outlives its token for want of a request. */
  start(tokens: () => readonly TokenEntry[] | null, every = SWEEP_EVERY_MS): void {
    // settings that can't be read hold no token: every session closes, as every request is refused meanwhile
    this.timer = setInterval(() => void this.sweep(tokens() ?? []).catch(this.o.sweepFailed), every);
    this.timer.unref(); // the sweep never keeps the process alive
  }

  /** How many sessions are open, for the tests and the diagnostic lines. */
  count(): number {
    return this.sessions.size;
  }

  /** [AGENT-37] Closes every session: the service stops. */
  async closeAll(): Promise<void> {
    clearInterval(this.timer);
    for (const id of [...this.sessions.keys()]) await this.close(id);
  }

  private async close(id: string): Promise<void> {
    const s = this.sessions.get(id);
    if (!s) return;
    this.sessions.delete(id);
    await s.transport.close();
    await s.server.close();
  }

  /** Sessions a token holds, those being opened counted. */
  private held(tokenId: string): number {
    return [...this.sessions.values()].filter((s) => s.token.id === tokenId).length + (this.opening.get(tokenId) ?? 0);
  }

  private reserve(tokenId: string, by: number): void {
    this.opening.set(tokenId, (this.opening.get(tokenId) ?? 0) + by);
  }

  /** [AGENT-37] A new session for `call.token`, within the limits: its own longest unused closed past 8; none past 64. */
  private async open(
    request: Request,
    call: { token: TokenEntry; body: unknown; authInfo: AuthInfo },
  ): Promise<Response> {
    const { token } = call;
    const all = this.sessions.size + [...this.opening.values()].reduce((a, b) => a + b, 0);
    if (all >= SESSIONS_IN_ALL) return jsonError(503, 'The agent holds as many sessions as it can: try again later.');
    this.reserve(token.id, 1);
    try {
      if (this.held(token.id) > SESSIONS_PER_TOKEN) {
        const own = [...this.sessions].filter(([, s]) => s.token.id === token.id);
        const [longest] = own.sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
        // all its places taken by sessions still opening: nothing of its own to close, so this one waits its turn
        if (!longest) return jsonError(503, 'This token is opening as many sessions as it may: try again later.');
        await this.close(longest[0]);
      }
      const server = this.o.serverFor(token);
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => void this.sessions.set(id, { token, transport, server, lastUsed: this.o.now() }),
        onsessionclosed: (id) => this.close(id), // the client's DELETE: its server closed with it
      });
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody: call.body, authInfo: call.authInfo });
      if (transport.sessionId === undefined || !this.sessions.has(transport.sessionId)) await server.close(); // never opened
      return response;
    } finally {
      this.reserve(token.id, -1);
    }
  }
}
