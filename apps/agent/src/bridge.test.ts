// [AGENT-44] The bridge as Claude Desktop runs it: its own process, the SDK's stdio client on one side, a service
// in the test on the other, in each revision; the person asked past the ceiling through it; the service stopped,
// restarted under it, closing the session, or refusing its token; where it sends, and when it sends again.
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { SdkHttpError, SdkErrorCode, type JSONRPCMessage } from '@modelcontextprotocol/client';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { scaledTimeout } from '../../../scripts/lib/load-limits';
import { tempDir } from '../../../scripts/lib/temp-dir';
import {
  bridgeKeychain,
  bridgeTarget,
  failureOf,
  NOT_RUNNING_BRIDGE_TEXT,
  startBridge,
  type BridgeTarget,
} from './bridge';
import { installationFiles } from './installation';
import type { Keychain } from './keychain';
import { settingsText, withTokenAdded, type AgentSettings } from './settings';
import { hashSecret } from './tokens';
import { askingClient, hermesCapture, servedOverHttp, tokenEntry } from './testing';

const BRIDGE = fileURLToPath(new URL('./bridge.ts', import.meta.url));
const AGENT_DIR = fileURLToPath(new URL('..', import.meta.url));

/** A seeded account served on `port` (any, if 0) to the settings `holder` holds, Hermes's alone unless given. */
const service = (port = 0, holder?: { settings: AgentSettings }) =>
  servedOverHttp({ port, ...(holder ? { holder } : {}) });

/**
 * The app's client of `era` through a bridge in its own process to `target`, answering the person's question with
 * `answer` (none: it can't ask); the bridge's lines for the app's log in `lines`. The bridge reads its target from a
 * file, as it reads the settings and the Keychain, so `retarget` changes what it reads next.
 */
async function throughBridge(
  target: BridgeTarget,
  era: 'modern' | 'legacy',
  answer?: { action: string; content?: unknown },
) {
  const dir = tempDir('bridge-target');
  onTestFinished(() => dir[Symbol.dispose]());
  const file = join(dir.path, 'target.json');
  const retarget = (t: BridgeTarget) =>
    writeFileSync(file, JSON.stringify('problem' in t ? t : { url: t.url.href, secret: t.secret }));
  retarget(target);
  const script = `
    import { readFileSync } from 'node:fs';
    import { startBridge } from ${JSON.stringify(BRIDGE)};
    import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
    const target = () => {
      const t = JSON.parse(readFileSync(process.env.BRIDGE_TARGET_FILE, 'utf8'));
      return t.problem ? t : { url: new URL(t.url), secret: t.secret };
    };
    const bridge = await startBridge({ app: new StdioServerTransport(), target, note: (l) => process.stderr.write(l + '\\n') });
    await bridge.closed;
    process.exit(0);
  `;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', '--input-type=module', '-e', script],
    cwd: AGENT_DIR,
    env: { PATH: process.env['PATH'] ?? '', BRIDGE_TARGET_FILE: file },
    stderr: 'pipe',
  });
  const lines: string[] = [];
  transport.stderr?.on('data', (chunk: Buffer) => lines.push(...chunk.toString('utf8').split('\n').filter(Boolean)));
  const { c, asked } = askingClient(era, answer);
  await c.connect(transport);
  return { c, asked, lines, retarget };
}

/** A bridge in this process, its app's side a stand-in that keeps what the bridge sends it in `sent`. */
async function inProcess(target: () => BridgeTarget) {
  const sent: JSONRPCMessage[] = [];
  const lines: string[] = [];
  const app = {
    start: async () => undefined,
    send: async (m: JSONRPCMessage) => void sent.push(m),
    close: async () => undefined,
  } as unknown as Parameters<typeof startBridge>[0]['app'];
  await startBridge({ app, target, note: (l) => void lines.push(l) });
  return { app, sent, lines };
}

/**
 * A test that starts a bridge in a process of its own (Node transpiling its imports through tsx) and a service: under a
 * second alone, past Vitest's 5 s on a busy machine, so its bound is a hang's (ADR 217), not a unit test's.
 */
const SPAWNS = { timeout: scaledTimeout(30_000) };

const to = (port: number): BridgeTarget => ({ url: new URL(`http://127.0.0.1:${port}/mcp`), secret: 'cin_hermes' });

describe.each(['modern', 'legacy'] as const)('[AGENT-44] the bridge, %s clients', SPAWNS, (era) => {
  it('[AGENT-44] passes the app’s calls to the service and back: the server, its tools, get_context', async () => {
    const s = await service();
    const { c, lines } = await throughBridge(to(s.port), era);
    expect(c.getServerVersion()).toMatchObject({ name: 'cinnabar' });
    expect((await c.listTools()).tools.map((t) => t.name)).toContain('create_task');
    const r = await c.callTool({ name: 'get_context', arguments: {} });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ sync: { upToDate: true } });
    if (era === 'legacy') expect(lines.join('\n')).toContain('bridge: the app speaks MCP 2025-11-25');
  });

  it('[AGENT-44] [AGENT-30] the person’s question past the ceiling reaches the app, and the answer the service', async () => {
    const s = await service();
    const { c, asked } = await throughBridge(to(s.port), era, { action: 'accept', content: { allow: true } });
    for (const title of ['Within the ceiling', 'Past it'])
      await c.callTool({ name: 'create_task', arguments: { title } });
    expect(asked).toHaveLength(1); // its words are the service's ([AGENT-30]'s own tests)
    expect(asked[0]).toMatch(/^Hermes wants to change 1 task .* Allow this once\?$/);
    expect(await s.titled('Past it')).toBe(1); // the yes reached the service
  });

  it('[AGENT-44] the service stopped: each request answered saying so; restarted: the app’s next call works', async () => {
    const s = await service();
    const { c, lines } = await throughBridge(to(s.port), era);
    await s.close();
    await expect(c.callTool({ name: 'get_context', arguments: {} })).rejects.toThrow(NOT_RUNNING_BRIDGE_TEXT);
    await service(s.port, s.holder); // a new service: the app's 2025-era session is unknown to it
    const r = await c.callTool({ name: 'get_context', arguments: {} });
    expect(r.isError).toBeFalsy();
    if (era === 'legacy') expect(lines).toContain('bridge: the app’s session was gone at the agent: opened again.');
    await c.close(); // the app leaves first: a service closing with a 2025-era stream's connection open waits out Node's keep-alive
  });

  it('[AGENT-44] a token the service refuses: the service’s own words', async () => {
    const s = await service();
    const { c } = await throughBridge(to(s.port), era);
    s.holder.settings = {
      ...s.holder.settings,
      tokens: [{ ...hermesCapture, hash: null, removed: '2026-12-08T10:00:00.000Z' }],
    };
    await expect(c.callTool({ name: 'get_context', arguments: {} })).rejects.toThrow(
      'A token the agent holds is needed: Authorization: Bearer <token>.',
    );
  });
});

describe.each(['modern', 'legacy'] as const)(
  '[AGENT-44] the bridge reads its target again, %s clients',
  SPAWNS,
  (era) => {
    it('[AGENT-44] the port changed and the service moved there: the app’s next call goes through, unrestarted', async () => {
      const s = await service();
      const { c, lines, retarget } = await throughBridge(to(s.port), era);
      expect((await c.callTool({ name: 'get_context', arguments: {} })).isError).toBeFalsy();
      const moved = await service(0, s.holder); // the person set another port and restarted the service
      retarget(to(moved.port));
      await s.close();
      expect((await c.callTool({ name: 'get_context', arguments: {} })).isError).toBeFalsy();
      expect(lines).toContain(
        `bridge: the agent’s address or the token’s secret changed: now http://127.0.0.1:${moved.port}/mcp.`,
      );
      await c.close();
    });

    it('[AGENT-44] the token replaced under its name, a new secret in the Keychain: the next call goes through', async () => {
      const s = await service();
      const { c, retarget } = await throughBridge(to(s.port), era);
      expect((await c.callTool({ name: 'get_context', arguments: {} })).isError).toBeFalsy();
      s.holder.settings = {
        ...s.holder.settings,
        tokens: [{ ...hermesCapture, id: 'id-new', hash: hashSecret('cin_new') }],
      };
      retarget({ url: new URL(`http://127.0.0.1:${s.port}/mcp`), secret: 'cin_new' });
      expect((await c.callTool({ name: 'get_context', arguments: {} })).isError).toBeFalsy();
      await c.close();
    });
  },
);

describe.each(['modern', 'legacy'] as const)(
  '[AGENT-44] requests arriving together across a change, %s clients',
  SPAWNS,
  (era) => {
    const burst = (c: Awaited<ReturnType<typeof throughBridge>>['c']) =>
      Promise.all(Array.from({ length: 8 }, () => c.callTool({ name: 'get_context', arguments: {} })));

    it('[AGENT-44] the token replaced while eight calls are on their way: every one goes through, none lost', async () => {
      const s = await service();
      const { c, retarget } = await throughBridge(to(s.port), era);
      await c.callTool({ name: 'get_context', arguments: {} });
      s.holder.settings = {
        ...s.holder.settings,
        tokens: [{ ...hermesCapture, id: 'id-new', hash: hashSecret('cin_new') }],
      };
      retarget({ url: new URL(`http://127.0.0.1:${s.port}/mcp`), secret: 'cin_new' });
      expect((await burst(c)).map((r) => r.isError ?? false)).toEqual(Array(8).fill(false));
      await c.close();
    });

    it('[AGENT-44] the service restarted on another port, then eight calls at once: every one goes through there', async () => {
      const s = await service();
      const { c, retarget } = await throughBridge(to(s.port), era);
      await c.callTool({ name: 'get_context', arguments: {} });
      const moved = await service(0, s.holder);
      retarget(to(moved.port));
      await s.close(); // the old port refuses: nothing sent there was done, so each is sent again at the new one
      expect((await burst(c)).map((r) => r.isError ?? false)).toEqual(Array(8).fill(false));
      await c.close();
    });
  },
);

describe('[AGENT-44] a request still running on a connection that is replaced', () => {
  it('[AGENT-44] finishes with its own answer there, and the old connection closes only after it', async () => {
    const s = await service();
    let held: (() => void) | null = null; // the first call's answer, written when the test releases it
    const release = () => {
      const answer = held;
      held = null; // once: the test releases it, and its end again
      answer?.();
    };
    // the old secret's service: a session opened, the first call slow (answered once released), a later one refused (401)
    const old = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      request.on('end', () => {
        if (request.method !== 'POST') return void response.writeHead(405).end(); // no stream, no DELETE: as a server may
        const { id, method } = JSON.parse(body) as { id?: number; method: string };
        const json = { 'content-type': 'application/json', 'mcp-session-id': 'old-session' };
        if (method === 'initialize') {
          const result = {
            protocolVersion: '2025-11-25',
            capabilities: { tools: {} },
            serverInfo: { name: 'old', version: '1' },
          };
          return void response.writeHead(200, json).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
        }
        if (id === undefined) return void response.writeHead(202).end();
        if (id !== 1) return void response.writeHead(401).end('{"error":{"message":"old secret"}}');
        held = () =>
          void response
            .writeHead(200, json)
            .end(JSON.stringify({ jsonrpc: '2.0', id, result: { content: [], slow: true } }));
      });
    });
    await new Promise<void>((resolve) => old.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      release();
      old.closeAllConnections();
      return new Promise<void>((resolve) => old.close(() => resolve()));
    });
    const oldUrl = `http://127.0.0.1:${(old.address() as AddressInfo).port}/mcp`;
    let target: BridgeTarget = { url: new URL(oldUrl), secret: 'cin_old' };
    const { app, sent, lines } = await inProcess(() => target);
    const call = (id: number): JSONRPCMessage => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'get_context', arguments: {} },
    });
    app.onmessage?.({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'app', version: '1' } },
    });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    app.onmessage?.({ jsonrpc: '2.0', method: 'notifications/initialized' });
    sent.length = 0;
    app.onmessage?.(call(1)); // on its way at the old connection
    target = to(s.port); // the token replaced: the next refusal moves the bridge
    app.onmessage?.(call(2));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ id: 2, result: { structuredContent: { sync: { upToDate: true } } } });
    expect(lines.some((l) => l.includes('old connection') && l.includes('closed'))).toBe(false); // call 1 still awaits
    release();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ id: 1, result: { slow: true } }); // its own answer, from where it was sent
    await vi.waitFor(() => expect(lines).toContain(`bridge: the old connection to ${oldUrl} closed.`));
    app.onclose?.();
  });
});

describe('[AGENT-44] a connection lost after its request was sent, the target moved meanwhile', () => {
  it('[AGENT-44] is answered that it may have been done, and never sent again, not even to the new target', async () => {
    const s = await service();
    let target: BridgeTarget = { url: new URL('http://127.0.0.1:1/mcp'), secret: 'cin_hermes' };
    let seen = 0;
    const dropping = createServer((request) => {
      seen += 1;
      target = to(s.port); // the port changed while the request was on its way
      request.socket.destroy(); // the answer never comes: the request may have been done
    });
    await new Promise<void>((resolve) => dropping.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => new Promise<void>((resolve) => dropping.close(() => resolve())));
    target = { url: new URL(`http://127.0.0.1:${(dropping.address() as AddressInfo).port}/mcp`), secret: 'cin_hermes' };
    const { app, sent } = await inProcess(() => target);
    app.onmessage?.({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_task', arguments: {} } });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ id: 1, error: { message: expect.stringContaining('may have been done') } });
    expect(seen).toBe(1);
    expect(await s.titled('')).toBe(0); // nothing reached the moved service either
    app.onclose?.();
  });
});

describe('[AGENT-44] a bridge started before its token was there', () => {
  it('[AGENT-44] answers with why until the token is added, then the app’s next initialize opens a session', async () => {
    const s = await service();
    let target: BridgeTarget = { problem: 'No token is called “Hermes”.' };
    const { app, sent } = await inProcess(() => target);
    const initialize = (id: number): JSONRPCMessage => ({
      jsonrpc: '2.0',
      id,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'app', version: '1' } },
    });
    app.onmessage?.(initialize(1));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ id: 1, error: { message: 'No token is called “Hermes”.' } });
    target = to(s.port); // the person added the token: read at the next request
    app.onmessage?.(initialize(2));
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ id: 2, result: { serverInfo: { name: 'cinnabar' } } });
    app.onclose?.();
  });
});

describe('[AGENT-37] [AGENT-44] a session the service closed', SPAWNS, () => {
  it('[AGENT-37] [AGENT-44] its token changed: the bridge opens the session again and the call goes through', async () => {
    const s = await service();
    const { c, lines } = await throughBridge(to(s.port), 'legacy');
    await c.callTool({ name: 'get_context', arguments: {} });
    s.holder.settings = { ...s.holder.settings, tokens: [{ ...hermesCapture, ceiling: 5 }] }; // closes its sessions
    expect((await c.callTool({ name: 'get_context', arguments: {} })).isError).toBeFalsy();
    expect(lines).toContain('bridge: the app’s session was gone at the agent: opened again.');
  });
});

/** An installation's folder holding `Hermes` (its id `id-Hermes`) on port 4567. */
function installation(): string {
  const dir = tempDir('agent-bridge');
  onTestFinished(() => dir[Symbol.dispose]());
  const path = join(dir.path, 'agent');
  mkdirSync(path, { mode: 0o700 });
  writeFileSync(installationFiles(path).settings, settingsText(withTokenAdded({ port: 4567 }, tokenEntry('Hermes'))));
  return path;
}

/** A Keychain holding `secrets` by token id; reading throws `fails` when given. */
const keychainWith = (secrets: Record<string, string>, fails?: string): Keychain => ({
  store: () => {},
  read: (id) => {
    if (fails) throw new Error(fails);
    return secrets[id] ?? null;
  },
  remove: () => {},
  removeAll: () => {},
});

describe('[AGENT-44] where the bridge sends', () => {
  it('[AGENT-44] the settings’ port, and the secret of the token the name means, its case and spaces as typed', () => {
    expect(bridgeTarget(installation(), ' hermes ', keychainWith({ 'id-Hermes': 'cin_x' }))).toEqual({
      url: new URL('http://127.0.0.1:4567/mcp'),
      secret: 'cin_x',
    });
  });

  it('[AGENT-44] else why, for every request: no such token, no secret kept, a Keychain that can’t be read, settings', () => {
    const dir = installation();
    expect(bridgeTarget(dir, 'Claude', keychainWith({}))).toEqual({
      problem: 'No token is called “Claude”: cinnabar-agent token list names them.',
    });
    expect(bridgeTarget(dir, 'Hermes', keychainWith({}))).toMatchObject({
      problem: expect.stringContaining('The Keychain holds no secret for the token “Hermes”'),
    });
    expect(bridgeTarget(dir, 'Hermes', keychainWith({}, 'The Keychain couldn’t read it (security’s exit 51)'))).toEqual(
      {
        problem: 'The Keychain couldn’t read it (security’s exit 51)',
      },
    );
    writeFileSync(installationFiles(dir).settings, '{ not json');
    expect(bridgeTarget(dir, 'Hermes', keychainWith({}))).toHaveProperty('problem');
  });

  it('[AGENT-44] no bridge at all without a Keychain (Linux) or a token named', () => {
    expect(bridgeKeychain('Hermes', null)).toEqual({
      problem:
        'The bridge is for Claude Desktop on the Mac. On Linux, give a client the HTTP address (status says it) and the secret.',
    });
    expect(bridgeKeychain(' ', keychainWith({}))).toMatchObject({ problem: expect.stringContaining('--token <name>') });
  });

  it('[AGENT-44] sends again only when nothing was done: a session gone, a connection refused; never a connection lost', () => {
    const cause = (code: string) => new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code }) });
    const http = (status: number, text: string) =>
      new SdkHttpError(SdkErrorCode.ClientHttpNotImplemented, 'Error POSTing', { status, statusText: '', text });
    expect(failureOf(http(404, 'Session not found.'), true)).toEqual({ kind: 'gone' });
    expect(failureOf(cause('ECONNREFUSED'), true)).toEqual({ kind: 'down' });
    for (const code of ['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'])
      expect(failureOf(cause(code), true)).toMatchObject({
        kind: 'said',
        text: expect.stringContaining('may have been done'),
      });
    // the service's own words, a JSON-RPC error's message or its text
    expect(
      failureOf(http(404, '{"jsonrpc":"2.0","error":{"code":-32001,"message":"Session not found."}}'), false),
    ).toEqual({
      kind: 'said',
      text: 'Session not found.',
    });
    expect(failureOf(http(413, 'This request is too large.\n'), true)).toEqual({
      kind: 'said',
      text: 'This request is too large.',
    });
  });
});

describe('[AGENT-44] a bridge with no way to the service', SPAWNS, () => {
  it('[AGENT-44] answers every request with why: no such token in the Keychain', async () => {
    const problem = 'The Keychain holds no secret for the token “Hermes”: add a token with cinnabar-agent token add …';
    await expect(throughBridge({ problem }, 'legacy')).rejects.toThrow(problem);
  });
});
