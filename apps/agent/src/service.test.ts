import { agentToolNamed, createAgentRunner, toolsOf, type AgentToolName } from '@cinnabar/core/agent';
import { AGENT_VERSION } from '@cinnabar/core/app-info';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { request } from 'node:http';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';
import { readSettings, type AgentSettings, type SettingsFile, type TokenEntry } from './settings';
import { createRecorder } from './audit';
import { settingsSource, startService, type ServedTool, type ServiceEvent } from './service';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { chmodSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { coreLogger, createAgentLog, runnerReport } from './log';
import { servedTools } from './tools';
import { seedNewAccount } from '@cinnabar/core';
import {
  createTestCore,
  fixedClock,
  homeZoneSet,
  asServedRunner,
  renameStep,
  sidebarView,
  TEST_STEPS,
} from '@cinnabar/core/testing';
import { agentTokenOf } from './writes/write-tool';
import { sync, tokenEntry } from './testing';

const token = (name: string, preset: string): TokenEntry => tokenEntry(name, { preset });
const tool = (name: AgentToolName): ServedTool => ({
  definition: {
    tool: agentToolNamed(name),
    title: name,
    description: `The test's ${name}.`,
    input: z.object({ say: z.string().optional() }),
    output: z.object({ said: z.string() }),
    hints: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  answer: async (args, t) => {
    const said = `${String(args['say'] ?? '')} to ${t.name}`;
    return { result: { content: [{ type: 'text', text: said }], structuredContent: { said } }, ids: ['view-1'] };
  },
});

let settings: AgentSettings | null;
let caughtUp: boolean;
let events: ServiceEvent[];
let stop: (() => Promise<void>) | undefined;
const clients: Client[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
  await stop?.();
  stop = undefined;
});

let clock = 0;
let openSessions: () => number = () => 0;
async function service(sweepEveryMs?: number): Promise<number> {
  clock = Date.now();
  settings = {
    ...(readSettings('{}') as SettingsFile).read,
    hosts: ['agent.example.com'],
    origins: ['https://claude.ai'],
    tokens: [
      token('looker', 'look'),
      token('capturer', 'capture'),
      token('newer', 'curator'), // a newer version's preset
      { ...token('remote', 'look'), remote: true },
    ],
  };
  caughtUp = true;
  events = [];
  const s = await startService({
    port: 0,
    settings: () => settings,
    tools: [tool('get_context'), tool('create_task')],
    caughtUp: () => caughtUp,
    record: (e) => void events.push(e),
    now: () => clock,
    ...(sweepEveryMs === undefined ? {} : { sweepEveryMs }),
  });
  stop = s.close;
  openSessions = s.openSessions;
  return s.port;
}

async function connect(port: number, secret: string, era: 'modern' | 'legacy'): Promise<Client> {
  const client = new Client(
    { name: 'test', version: '1' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${secret}` } },
  });
  await client.connect(transport);
  clients.push(client);
  return client;
}

describe.each(['modern', 'legacy'] as const)('[AGENT-01] the service, %s clients', (era) => {
  it('[AGENT-02] [AGENT-29] a token is shown its preset’s tools alone, by a server named cinnabar', async () => {
    const port = await service();
    const looker = await connect(port, 'cin_looker', era);
    expect((await looker.listTools()).tools.map((t) => t.name)).toEqual(['get_context']);
    expect(looker.getServerVersion()).toMatchObject({ name: 'cinnabar', version: AGENT_VERSION });
    const capturer = await connect(port, 'cin_capturer', era);
    expect((await capturer.listTools()).tools.map((t) => t.name)).toEqual(['get_context', 'create_task']);
  });

  it('[AGENT-29] a call outside the preset is refused naming the preset it needs, and recorded', async () => {
    const port = await service();
    const looker = await connect(port, 'cin_looker', era);
    const result = await looker.callTool({ name: 'create_task', arguments: {} });
    expect(result).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'This token’s preset, Look, doesn’t include create_task: it needs Capture.' }],
    });
    expect(events.at(-1)).toMatchObject({ kind: 'call', tool: 'create_task', outcome: 'refused:preset' });
  });

  it('[AGENT-19] a call acts as its token, and is recorded', async () => {
    const port = await service();
    const capturer = await connect(port, 'cin_capturer', era);
    const result = await capturer.callTool({ name: 'get_context', arguments: { say: 'hello' } });
    expect(result).toMatchObject({ structuredContent: { said: 'hello to capturer' } });
    expect(events.at(-1)).toMatchObject({ kind: 'call', tool: 'get_context', outcome: 'ok' });
  });

  it('[AGENT-29] a token whose preset this version can’t read is shown no tool, and refused each', async () => {
    const port = await service();
    const newer = await connect(port, 'cin_newer', era);
    expect((await newer.listTools()).tools).toEqual([]);
    expect(await newer.callTool({ name: 'get_context', arguments: {} })).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: expect.stringContaining('can’t be read by this version') }],
    });
  });

  it('[AGENT-36] every tool answers that it is still catching up until the replica has once', async () => {
    const port = await service();
    caughtUp = false;
    const looker = await connect(port, 'cin_looker', era);
    expect(await looker.callTool({ name: 'get_context', arguments: {} })).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'Still catching up with the account: try again in a minute.' }],
    });
  });
});

describe('[AGENT-19] the service’s door', () => {
  /** A POST with any headers, `Host` included (which `fetch` won't send as given): its status. */
  const post = (port: number, headers: Record<string, string>, body = '{}') =>
    new Promise<{ status: number; connection?: string | undefined }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: '/mcp',
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
        },
        (res) => {
          res.resume();
          resolve({ status: res.statusCode ?? 0, connection: res.headers.connection });
        },
      );
      req.on('error', reject);
      req.end(body);
    });

  it('[AGENT-19] refuses no token, a host it doesn’t answer, an origin not listed, each recorded without the secret', async () => {
    const port = await service();
    expect((await post(port, {})).status).toBe(401);
    expect((await post(port, { authorization: 'Bearer cin_looker', host: `evil.example:${port}` })).status).toBe(421);
    expect((await post(port, { authorization: 'Bearer cin_looker', origin: 'https://evil.example' })).status).toBe(403);
    expect(events.map((e) => (e.kind === 'refused' ? e.refusal.reason : e.kind))).toEqual(['token', 'host', 'origin']);
    expect(JSON.stringify(events)).not.toContain('cin_looker');
  });

  it('[AGENT-19] takes a listed host with a remote token, and a listed origin', async () => {
    const port = await service();
    expect((await post(port, { authorization: 'Bearer cin_remote', host: 'agent.example.com' })).status).not.toBe(421);
    expect((await post(port, { authorization: 'Bearer cin_remote', host: 'agent.example.com' })).status).not.toBe(403);
    expect((await post(port, { authorization: 'Bearer cin_looker', host: 'agent.example.com' })).status).toBe(403);
    expect((await post(port, { authorization: 'Bearer cin_looker', origin: 'https://claude.ai' })).status).not.toBe(
      403,
    );
    expect(events.filter((e) => e.kind === 'refused').map((e) => e.kind === 'refused' && e.refusal.reason)).toEqual([
      'remote',
    ]);
  });

  it('[AGENT-19] refuses a body over 1 MB, and a path that isn’t /mcp', async () => {
    const port = await service();
    expect(await post(port, { authorization: 'Bearer cin_looker' }, 'x'.repeat(1024 * 1024 + 1))).toEqual({
      status: 413,
      connection: 'close', // its body left unread, the connection carries nothing more
    });
    const other = await fetch(`http://127.0.0.1:${port}/`, { headers: { authorization: 'Bearer cin_looker' } });
    expect(other.status).toBe(404);
  });

  it('[AGENT-19] answers a body that isn’t JSON as no JSON-RPC message, never as a 2025-era request', async () => {
    const port = await service();
    const answer = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer cin_looker',
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: '{not json',
    });
    expect(answer.status).toBe(400);
    expect(await answer.text()).not.toContain('initialize'); // the 2025 route's refusal names initialize
  });

  it('[AGENT-31] [AGENT-19] a token removed takes effect at once, and unreadable settings refuse everything', async () => {
    const port = await service();
    const looker = await connect(port, 'cin_looker', 'modern');
    expect((await looker.listTools()).tools).toHaveLength(1);
    settings = { ...settings!, tokens: [] };
    expect((await post(port, { authorization: 'Bearer cin_looker' })).status).toBe(401);
    settings = null;
    expect((await post(port, { authorization: 'Bearer cin_capturer' })).status).toBe(503);
  });
});

describe('[AGENT-31] the settings the service reads', () => {
  it('[AGENT-31] are read again when the file is replaced, and refuse everything while they can’t be read', () => {
    const dir = tempDir('agent-settings');
    onTestFinished(() => dir[Symbol.dispose]());
    const path = join(dir.path, 'settings.json');
    const problems: string[] = [];
    const current = settingsSource(path, (p) => void problems.push(p));
    expect(current()).toBeNull();
    const put = (text: string) => {
      writeFileSync(`${path}.new`, text);
      renameSync(`${path}.new`, path); // as the command line writes it: a new file put in place
    };
    put(JSON.stringify({ name: 'Studio agent' }));
    expect(current()?.name).toBe('Studio agent');
    put(JSON.stringify({ name: 'Renamed' }));
    expect(current()?.name).toBe('Renamed');
    put('{ damaged');
    expect([current(), current()]).toEqual([null, null]);
    put(JSON.stringify({ name: 'Readable' }));
    expect(current()?.name).toBe('Readable');
    put(JSON.stringify({ name: 'Unreadable' }));
    chmodSync(path, 0o000); // a file the service can't read: refused, never the settings read before
    expect([current(), current()]).toEqual([null, null]);
    expect(problems).toEqual([
      'settings.json is missing.',
      'settings.json isn’t JSON.',
      'settings.json can’t be read (EACCES).',
    ]);
  });

  it('[AGENT-31] [AGENT-19] a token removed from the file is refused at once by the running service', async () => {
    const dir = tempDir('agent-settings');
    onTestFinished(() => dir[Symbol.dispose]());
    const path = join(dir.path, 'settings.json');
    const write = (tokens: TokenEntry[]) => {
      writeFileSync(`${path}.new`, JSON.stringify({ tokens }));
      renameSync(`${path}.new`, path);
    };
    write([token('looker', 'look')]);
    const s = await startService({
      port: 0,
      settings: settingsSource(path, () => {}),
      tools: [tool('get_context')],
      caughtUp: () => true,
      record: () => {},
    });
    onTestFinished(() => s.close());
    const status = () =>
      fetch(`http://127.0.0.1:${s.port}/`, { headers: { authorization: 'Bearer cin_looker' } }).then((r) => r.status);
    expect(await status()).toBe(404); // past the door: the path is the only thing wrong
    write([]);
    expect(await status()).toBe(401);
  });
});

describe('[AGENT-07] [AGENT-34] what the service keeps of its requests', () => {
  it('[AGENT-07] [AGENT-34] holds no text a request carried: not its headers, its body, its arguments or an error’s words', async () => {
    const MARKER = 'Pick up the cinnamon';
    const dir = tempDir('agent-records');
    onTestFinished(() => dir[Symbol.dispose]());
    const log = createAgentLog(join(dir.path, 'agent.log'));
    const failing: ServedTool = {
      ...tool('get_context'),
      answer: () => Promise.reject(new Error(`could not read “${MARKER}”`)),
    };
    settings = { ...(readSettings('{}') as SettingsFile).read, tokens: [token('looker', 'look')] };
    const s = await startService({
      port: 0,
      settings: () => settings,
      tools: [failing, tool('list_tags')],
      caughtUp: () => true,
      record: createRecorder(join(dir.path, 'audit'), log),
    });
    onTestFinished(() => s.close());
    const client = await connect(s.port, 'cin_looker', 'modern');
    await client.callTool({ name: 'get_context', arguments: { say: MARKER } }).catch(() => undefined);
    await client.callTool({ name: MARKER, arguments: { say: MARKER } }).catch(() => undefined);
    await client.callTool({ name: 'create_task', arguments: { title: MARKER } });
    await client.callTool({ name: 'list_tags', arguments: { say: MARKER } }); // its ids are those it found, not what it was sent
    const raw = (headers: Record<string, string>, body: string) =>
      new Promise<void>((resolve) => {
        const req = request({ host: '127.0.0.1', port: s.port, path: '/mcp', method: 'POST', headers }, (res) => {
          res.resume();
          res.on('end', resolve);
        });
        req.on('error', () => resolve());
        req.end(body);
      });
    await raw({ authorization: `Bearer ${MARKER}` }, MARKER);
    await raw({ host: `${MARKER.replaceAll(' ', '')}.example`, authorization: 'Bearer cin_looker' }, MARKER);
    await raw({ origin: `https://${MARKER.replaceAll(' ', '')}.example`, authorization: 'Bearer cin_looker' }, MARKER);
    const kept = [
      readFileSync(join(dir.path, 'agent.log'), 'utf8'),
      ...readdirSync(join(dir.path, 'audit')).map((f) => readFileSync(join(dir.path, 'audit', f), 'utf8')),
    ].join('\n');
    expect(kept).toContain('"outcome":"error"'); // the failed call was kept, by its outcome alone
    expect(kept).toContain('"ids":["view-1"]');
    expect(kept).toContain(
      '"tool":"create_task","token":{"id":"id-looker","name":"looker"},"outcome":"refused:preset"',
    );
    // [AGENT-07] a tool the agent doesn't have is recorded too, as `unknown`, never by the name the client sent
    expect(kept).toContain(
      '"tool":"unknown","token":{"id":"id-looker","name":"looker"},"outcome":"refused:unknown-tool"',
    );
    expect(kept.toLowerCase()).not.toContain('cinnamon');
  });
});

describe('[AGENT-07] [AGENT-34] the tools’ records', () => {
  it('[AGENT-07] [AGENT-34] hold none of the account’s text, nor what the calls sent, failing calls included', async () => {
    const MARKER = 'cinnamon';
    const dir = tempDir('agent-records');
    onTestFinished(() => dir[Symbol.dispose]());
    const log = createAgentLog(join(dir.path, 'agent.log'));
    const t = createTestCore({ clock: fixedClock() });
    await seedNewAccount(t.ctx);
    await homeZoneSet(t, 'Europe/Berlin');
    const id = await t.task({ title: `Pick up the ${MARKER}`, notes: `The ${MARKER} jar`, tags: [MARKER] });
    await t.task({ title: `More ${MARKER}`, parentId: id });
    const view = await sidebarView(t, `All ${MARKER}`);
    const runner = createAgentRunner({
      storage: t.storage,
      clock: t.ctx.clock,
      logger: coreLogger(log),
      report: runnerReport(log),
      steps: TEST_STEPS,
    });
    runner.start();
    await runner.settled();
    const assistant = token('assistant', 'assistant'); // its steps, then its undo over HTTP
    await runner.step(agentTokenOf(assistant), { tool: 'update_task' }, renameStep(id, `Pick up more ${MARKER}`));
    await runner.step(agentTokenOf(assistant), { tool: 'update_task' }, renameStep(id, `Pick up the ${MARKER} jar`));
    settings = { ...(readSettings('{}') as SettingsFile).read, tokens: [assistant] };
    const s = await startService({
      port: 0,
      settings: () => settings,
      tools: servedTools({ runner: asServedRunner(runner), sync: () => sync, update: () => null, webApp: () => null }),
      caughtUp: () => true,
      record: createRecorder(join(dir.path, 'audit'), log),
    });
    onTestFinished(() => s.close());
    const client = await connect(s.port, 'cin_assistant', 'modern');
    // [AGENT-29] the served tools listed for its preset, exactly
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(toolsOf('assistant').map((t) => t.name));
    const answers: string[] = [];
    const calls: [string, Record<string, unknown>][] = [
      ['get_context', {}],
      ['list_views', {}],
      ['run_view', { view_id: view }],
      ['run_view', { view_id: MARKER }],
      ['query', { filter: `#${MARKER}` }],
      ['query', { filter: `Pick up the ${MARKER} & (` }], // doesn't parse
      ['query', { sql_where: `title = '${MARKER}' ; DROP TABLE task` }],
      ['query', { filter: 'open', cursor: MARKER }],
      ['get_task', { id }],
      ['get_task', { id: MARKER }],
      ['list_properties', {}],
      ['list_tags', {}],
      ['list_trash', { cursor: MARKER }],
      ['undo', { dry_run: true, n: 2 }],
      ['undo', { request_id: MARKER }],
      ['undo', { request_id: MARKER }], // a retry
      ['undo', { n: 0 }], // refused by its schema
      ['undo', { [MARKER]: 1 }], // a field it doesn't take
    ];
    for (const [name, args] of calls) answers.push(JSON.stringify(await client.callTool({ name, arguments: args })));
    expect(answers.join()).toContain(`Pick up the ${MARKER}`); // the account's text reached the answers
    const logPath = join(dir.path, 'agent.log');
    const kept = [
      existsSync(logPath) ? readFileSync(logPath, 'utf8') : '', // none, when nothing was worth a line
      ...readdirSync(join(dir.path, 'audit')).map((f) => readFileSync(join(dir.path, 'audit', f), 'utf8')),
    ].join('\n');
    expect(kept.split('\n').filter((l) => l.includes('"tool"'))).toHaveLength(calls.length); // each call kept
    expect(kept).toContain(`"ids":["${id}"]`);
    expect(answers.join()).toContain(': undone.'); // the undo took back the last rename, in the app's words
    expect(kept.toLowerCase()).not.toContain(MARKER);
  });
});

describe('[AGENT-07] a record that can’t be written', () => {
  it('[AGENT-07] never turns a call’s work into an error: the call answers, the failure is a diagnostic line', async () => {
    const dir = tempDir('agent-records');
    onTestFinished(() => dir[Symbol.dispose]());
    const lines: string[] = [];
    const audit = join(dir.path, 'audit');
    const record = createRecorder(audit, { warn: (m) => void lines.push(m) });
    rmSync(audit, { recursive: true });
    writeFileSync(audit, ''); // a file where the audit folder was: every write fails
    settings = { ...(readSettings('{}') as SettingsFile).read, tokens: [token('looker', 'look')] };
    const s = await startService({
      port: 0,
      settings: () => settings,
      tools: [tool('get_context')],
      caughtUp: () => true,
      record,
    });
    onTestFinished(() => s.close());
    const client = await connect(s.port, 'cin_looker', 'modern');
    expect(await client.callTool({ name: 'get_context', arguments: { say: 'hi' } })).toMatchObject({
      structuredContent: { said: 'hi to looker' },
    });
    expect(lines).toEqual(['A call couldn’t be written to the audit log.']);
  });
});

/** [AGENT-37] A 2025-era `initialize`, as Hermes sends it: the session id the service answers with, or its status. */
async function initialize(port: number, secret: string): Promise<{ status: number; session: string | null }> {
  const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secret}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'hermes', version: '1' } },
    }),
  });
  await r.body?.cancel();
  return { status: r.status, session: r.headers.get('mcp-session-id') };
}

/** [AGENT-37] A ping on `session` with `secret`: the status it answers with. */
async function pinged(port: number, secret: string, session: string): Promise<number> {
  const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secret}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-session-id': session,
      'mcp-protocol-version': '2025-11-25',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
  });
  await r.body?.cancel();
  return r.status;
}

describe('[AGENT-37] a 2025-era client’s session', () => {
  it('[AGENT-37] is its own: the SDK’s client works in it; another token’s request on it is an unknown session', async () => {
    const port = await service();
    const client = await connect(port, 'cin_capturer', 'legacy');
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(['get_context', 'create_task']);
    const { session } = await initialize(port, 'cin_looker');
    expect(session).toMatch(/^[0-9a-f-]{36}$/);
    expect(await pinged(port, 'cin_looker', session!)).toBe(200);
    expect(await pinged(port, 'cin_capturer', session!)).toBe(404);
  });

  it('[AGENT-37] closes when its token changes, or after 30 minutes unused', async () => {
    const port = await service();
    const changed = (await initialize(port, 'cin_looker')).session!;
    settings = { ...settings!, tokens: settings!.tokens.map((t) => (t.name === 'looker' ? { ...t, ceiling: 5 } : t)) };
    expect(await pinged(port, 'cin_looker', changed)).toBe(404);
    const idle = (await initialize(port, 'cin_looker')).session!;
    expect(await pinged(port, 'cin_looker', idle)).toBe(200);
    clock += 31 * 60 * 1000;
    expect(await pinged(port, 'cin_looker', idle)).toBe(404);
  });

  it('[AGENT-37] at most 8 a token, its longest unused closed first; at most 64 in all, a new one refused', async () => {
    const port = await service();
    const first = (await initialize(port, 'cin_looker')).session!;
    for (let i = 0; i < 8; i++) await initialize(port, 'cin_looker');
    expect(await pinged(port, 'cin_looker', first)).toBe(404); // the ninth closed the first
    for (const name of ['capturer', 'remote']) for (let i = 0; i < 8; i++) await initialize(port, `cin_${name}`);
    settings = {
      ...settings!,
      tokens: [...settings!.tokens, ...Array.from({ length: 6 }, (_, i) => token(`extra${i}`, 'look'))],
    };
    for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) await initialize(port, `cin_extra${i}`);
    expect((await initialize(port, 'cin_newer')).status).toBe(503); // 64 open: refused, no other token's closed
  });
});

/** [AGENT-37] A request on `session` with `secret`, by method: its status, its body left unread. */
async function onSession(
  port: number,
  secret: string,
  session: string,
  method: 'GET' | 'DELETE',
  signal?: AbortSignal,
) {
  const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method,
    headers: {
      authorization: `Bearer ${secret}`,
      accept: 'text/event-stream',
      'mcp-session-id': session,
      'mcp-protocol-version': '2025-11-25',
    },
    ...(signal ? { signal } : {}),
  });
  return r;
}

describe('[AGENT-37] a session’s end', () => {
  it('[AGENT-37] comes with its token’s removal, heard on any request; with the client’s DELETE; with the service', async () => {
    const port = await service();
    await initialize(port, 'cin_looker');
    const deleted = (await initialize(port, 'cin_capturer')).session!;
    expect(openSessions()).toBe(2);
    settings = {
      ...settings!,
      tokens: settings!.tokens.map((t) => (t.name === 'looker' ? { ...t, removed: '2026-12-07T11:00:00.000Z' } : t)),
    };
    await (await connect(port, 'cin_remote', 'modern')).listTools(); // another token's modern request: the sweep runs
    expect(openSessions()).toBe(1);
    expect((await onSession(port, 'cin_capturer', deleted, 'DELETE')).status).toBe(200);
    expect(openSessions()).toBe(0);
    await initialize(port, 'cin_capturer');
    await stop?.();
    stop = undefined;
    expect(openSessions()).toBe(0);
  });

  it('[AGENT-37] a 2025-era request without a session, other than initialize, is refused: never answered without one', async () => {
    const port = await service();
    const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer cin_looker',
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain('opens a session with initialize first');
  });

  it('[AGENT-37] [AGENT-07] a batch is refused in a session and without one: no call in it runs or goes unrecorded', async () => {
    const port = await service();
    const capturer = await initialize(port, 'cin_capturer');
    const batch = [
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_context', arguments: {} } },
    ];
    for (const session of [capturer.session, null]) {
      const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer cin_capturer',
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-11-25',
          ...(session ? { 'mcp-session-id': session } : {}),
        },
        body: JSON.stringify(batch),
      });
      expect(r.status).toBe(400);
      expect(await r.text()).toContain('A batch of messages isn’t answered');
    }
    expect(events.filter((e) => e.kind === 'call')).toEqual([]);
  });

  it('[AGENT-37] [AGENT-29] a session used only by calls refused for the preset stays open: each is a use', async () => {
    const port = await service();
    const looker = await initialize(port, 'cin_looker');
    const outside = async () => {
      const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer cin_looker',
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-11-25',
          'mcp-session-id': looker.session!,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: { name: 'create_task', arguments: {} },
        }),
      });
      await r.body?.cancel();
      return r.status;
    };
    clock += 20 * 60_000;
    expect(await outside()).toBe(200); // refused for its preset, in the session
    clock += 20 * 60_000; // 40 minutes since it opened, 20 since its last use
    expect(await pinged(port, 'cin_looker', looker.session!)).toBe(200);
  });

  it('[AGENT-07] a call its session’s transport refuses as a request (no Accept it can answer) reached no tool: nothing recorded', async () => {
    const port = await service();
    const looker = await initialize(port, 'cin_looker');
    for (const name of ['no_such_tool', 'get_context']) {
      const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer cin_looker',
          'content-type': 'application/json',
          accept: 'text/plain',
          'mcp-protocol-version': '2025-11-25',
          'mcp-session-id': looker.session!,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { say: 5 } } }),
      });
      await r.body?.cancel();
      expect(r.status, name).toBe(406);
    }
    expect(events.filter((e) => e.kind === 'call')).toEqual([]);
  });

  it('[AGENT-37] [AGENT-29] [AGENT-07] a 2025-era call outside a session is refused there, whatever it asks: no preset’s answer, nothing recorded', async () => {
    const port = await service();
    const capturer = await initialize(port, 'cin_capturer');
    const calls = [
      { name: 'create_task', arguments: {} }, // outside the Look preset
      { name: 'get_context', arguments: { say: 5 } }, // arguments its schema refuses
      { name: 'no_such_tool', arguments: {} }, // no tool of the agent's
    ];
    for (const [i, params] of calls.entries()) {
      for (const session of [null, capturer.session]) {
        const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
          method: 'POST',
          headers: {
            authorization: 'Bearer cin_looker',
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'mcp-protocol-version': '2025-11-25',
            ...(session ? { 'mcp-session-id': session } : {}),
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params }),
        });
        await r.body?.cancel();
        expect(r.status, `${params.name}, ${session ? 'another token’s session' : 'no session'}`).toBe(
          session ? 404 : 400,
        );
      }
    }
    expect(events.filter((e) => e.kind === 'call')).toEqual([]);
  });

  it('[AGENT-37] a client that drops its standing stream can open it again', async () => {
    const port = await service();
    const session = (await initialize(port, 'cin_looker')).session!;
    const first = new AbortController();
    expect((await onSession(port, 'cin_looker', session, 'GET', first.signal)).status).toBe(200);
    first.abort();
    await expect
      .poll(async () => {
        const again = new AbortController();
        const r = await onSession(port, 'cin_looker', session, 'GET', again.signal);
        again.abort();
        return r.status;
      })
      .toBe(200);
  });
});

describe('[AGENT-37] a session, further', () => {
  it('[AGENT-37] closes within the sweep’s time when its token is removed, without a request', async () => {
    const port = await service(20);
    await initialize(port, 'cin_looker');
    expect(openSessions()).toBe(1);
    settings = {
      ...settings!,
      tokens: settings!.tokens.map((t) => (t.name === 'looker' ? { ...t, removed: '2026-12-07T11:00:00.000Z' } : t)),
    };
    await expect.poll(() => openSessions()).toBe(0);
  });

  it('[AGENT-37] [AGENT-19] a tool called in a session acts as its request’s token, recorded as its token', async () => {
    const port = await service();
    const capturer = await connect(port, 'cin_capturer', 'legacy');
    expect(await capturer.callTool({ name: 'get_context', arguments: { say: 'hi' } })).toMatchObject({
      structuredContent: { said: 'hi to capturer' },
    });
    expect(events.at(-1)).toMatchObject({ kind: 'call', token: settings!.tokens.find((t) => t.name === 'capturer') });
  });

  it('[AGENT-37] opened at once, a token’s sessions still stop at 8', async () => {
    const port = await service();
    const opened = await Promise.all(Array.from({ length: 12 }, () => initialize(port, 'cin_looker')));
    expect(opened.filter((o) => o.session !== null).length).toBeGreaterThanOrEqual(8);
    expect(openSessions()).toBeLessThanOrEqual(8);
  });
});
