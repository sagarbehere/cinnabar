// [AGENT-44] The bridge as Claude Desktop runs it: its own process, the SDK's stdio client on one side, a service
// in the test on the other, in each revision; the person asked past the ceiling through it; the service stopped,
// restarted under it, or refusing its token.
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NOT_RUNNING_BRIDGE_TEXT, type BridgeTarget } from './bridge';
import type { AgentSettings } from './settings';
import { askingClient, hermesCapture, servedOverHttp } from './testing';

const BRIDGE = fileURLToPath(new URL('./bridge.ts', import.meta.url));
const AGENT_DIR = fileURLToPath(new URL('..', import.meta.url));

/** A seeded account served on `port` (any, if 0) to the settings `holder` holds, Hermes's alone unless given. */
const service = (port = 0, holder?: { settings: AgentSettings }) =>
  servedOverHttp({ port, ...(holder ? { holder } : {}) });

/**
 * The app's client of `era` through a bridge in its own process to `target`, answering the person's question with
 * `answer` (none: it can't ask); the bridge's lines for the app's log in `lines`.
 */
async function throughBridge(
  target: BridgeTarget,
  era: 'modern' | 'legacy',
  answer?: { action: string; content?: unknown },
) {
  const script = `
    import { startBridge } from ${JSON.stringify(BRIDGE)};
    import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
    const t = JSON.parse(process.env.BRIDGE_TARGET);
    const target = t.problem ? t : { url: new URL(t.url), secret: t.secret };
    const bridge = await startBridge({ app: new StdioServerTransport(), target, note: (l) => process.stderr.write(l + '\\n') });
    await bridge.closed;
    process.exit(0);
  `;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', '--input-type=module', '-e', script],
    cwd: AGENT_DIR,
    env: { PATH: process.env['PATH'] ?? '', BRIDGE_TARGET: JSON.stringify(target) },
    stderr: 'pipe',
  });
  const lines: string[] = [];
  transport.stderr?.on('data', (chunk: Buffer) => lines.push(...chunk.toString('utf8').split('\n').filter(Boolean)));
  const { c, asked } = askingClient(era, answer);
  await c.connect(transport);
  return { c, asked, lines };
}

const to = (port: number): BridgeTarget => ({ url: new URL(`http://127.0.0.1:${port}/mcp`), secret: 'cin_hermes' });

describe.each(['modern', 'legacy'] as const)('[AGENT-44] the bridge, %s clients', (era) => {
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
    if (era === 'legacy') expect(lines).toContain('bridge: the agent restarted; the app’s session was opened again.');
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

describe('[AGENT-44] a bridge with no way to the service', () => {
  it('[AGENT-44] answers every request with why: no such token in the Keychain', async () => {
    const problem = 'The Keychain holds no token “Hermes” of this installation: cinnabar-agent token add Hermes …';
    await expect(throughBridge({ problem }, 'legacy')).rejects.toThrow(problem);
  });
});
