// [AGENT-37] The session route on its own: its limits while sessions are still opening, and its sweep's failures.
import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it, onTestFinished } from 'vitest';
import { Sessions } from './sessions';
import type { TokenEntry } from './settings';

const token: TokenEntry = {
  id: 'id-hermes',
  name: 'Hermes',
  preset: 'look',
  ceiling: 100,
  remote: false,
  hash: 'unused',
  created: '2026-12-07T10:00:00.000Z',
  removed: null,
};
const authInfo = { token: token.id, clientId: token.id, scopes: [], extra: { token } };

/** A 2025-era `initialize`, as a client opens a session with it. */
const initialize = () => {
  const body = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'hermes', version: '1' } },
  };
  const request = new Request('http://127.0.0.1/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body),
  });
  return { request, body };
};

/** Servers whose connecting waits for `open()`, so every session asked for is still opening together. */
function heldServers(o: { closeFails?: boolean } = {}) {
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  const make = () => {
    const server = new McpServer({ name: 'cinnabar', version: 'test' });
    const connect = server.connect.bind(server);
    server.connect = async (transport) => {
      await gate;
      return connect(transport);
    };
    if (o.closeFails) server.close = () => Promise.reject(new Error('“Pick up the cinnamon” wouldn’t close'));
    return server;
  };
  return { make, open: () => open() };
}

describe('[AGENT-37] the session route', () => {
  it('[AGENT-37] a token’s ninth session asked for while eight are still opening is refused: none of its own to close', async () => {
    const servers = heldServers();
    const sessions = new Sessions({ serverFor: servers.make, now: () => 0, sweepFailed: () => {} });
    onTestFinished(() => sessions.closeAll());
    const asked = Array.from({ length: 9 }, () => {
      const { request, body } = initialize();
      return sessions.handle(request, { token, body, authInfo });
    });
    servers.open();
    const statuses = (await Promise.all(asked)).map((r) => r.status);
    expect(statuses.filter((s) => s === 503)).toHaveLength(1);
    expect(sessions.count()).toBe(8);
  });

  it('[AGENT-37] [AGENT-34] a sweep between requests that fails is reported, never thrown', async () => {
    const servers = heldServers({ closeFails: true });
    const failed: unknown[] = [];
    const sessions = new Sessions({ serverFor: servers.make, now: () => 0, sweepFailed: (e) => void failed.push(e) });
    servers.open();
    const { request, body } = initialize();
    await sessions.handle(request, { token, body, authInfo });
    expect(sessions.count()).toBe(1);
    sessions.start(() => [], 10); // its token gone: the sweep closes the session, whose server won't close
    await expect.poll(() => failed.length).toBeGreaterThan(0);
    await sessions.closeAll().catch(() => {}); // the test's own end: the same refusal to close, already reported
  });
});
