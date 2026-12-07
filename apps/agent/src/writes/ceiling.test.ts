// [AGENT-30] Past a token's ceiling over HTTP, with the SDK's own client in each revision: the person is asked through
// the client, a yes lets the call through (and counts), a no writes nothing, and a client that can't ask is told how the
// person raises the ceiling.
import { seedNewAccount } from '@cinnabar/core';
import { createAgentRunner } from '@cinnabar/core/agent';
import { createTestCore, fixedClock, storedRows } from '@cinnabar/core/testing';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { startService, type ServedTool, type ServiceEvent } from '../service';
import { CREATE_TASK } from './create-task';
import { readSettings, type SettingsFile } from '../settings';
import { hashSecret } from '../tokens';
import { servedTools } from '../tools';

const clients: Client[] = [];
let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
  await stop?.();
  stop = undefined;
});

const hermesToken = {
  id: 'id-hermes',
  name: 'Hermes',
  preset: 'capture',
  ceiling: 1,
  remote: false,
  hash: hashSecret('cin_hermes'),
  created: '2026-12-07T10:00:00.000Z',
  removed: null,
};
/** A step's answer, as the output schema takes it. */
const done = {
  step_id: null,
  label: null,
  toast: null,
  changed: { tasks: [], views: [], more: 0 },
  again: false,
  read: null,
  dry_run: false,
};

/** The service over a seeded account, its one token's ceiling 1 an hour. */
async function service() {
  const t = createTestCore({ clock: fixedClock() });
  await seedNewAccount(t.ctx);
  const runner = createAgentRunner({ storage: t.storage, clock: t.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  const settings = { ...(readSettings('{}') as SettingsFile).read, tokens: [hermesToken] };
  const events: ServiceEvent[] = [];
  const s = await startService({
    port: 0,
    settings: () => settings,
    tools: servedTools({ runner, sync: () => ({ upToDate: true, words: 'Synced.' }) }),
    caughtUp: () => true,
    record: (e) => void events.push(e),
  });
  stop = s.close;
  const titled = async (title: string) => (await storedRows(t, 'task')).filter((r) => r['title'] === title).length;
  return { port: s.port, events, titled };
}

/** A client of `era`, answering the person's question with `answer` (none: it can't ask). */
async function client(port: number, era: 'modern' | 'legacy', answer?: { action: string; content?: unknown }) {
  const c = new Client(
    { name: 'test', version: '1' },
    {
      ...(era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {}),
      ...(answer ? { capabilities: { elicitation: { form: {} } } } : {}),
    },
  );
  const asked: string[] = [];
  if (answer)
    c.setRequestHandler('elicitation/create', async (request) => {
      asked.push((request.params as { message: string }).message);
      return answer as never;
    });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
      requestInit: { headers: { authorization: 'Bearer cin_hermes' } },
    }),
  );
  clients.push(c);
  return { c, asked };
}

describe.each(['modern', 'legacy'] as const)('[AGENT-30] past the ceiling, %s clients', (era) => {
  it('[AGENT-30] the person is asked; a yes lets this one call through, and it counts', async () => {
    const s = await service();
    const { c, asked } = await client(s.port, era, { action: 'accept', content: { allow: true } });
    await c.callTool({ name: 'create_task', arguments: { title: 'First' } }); // the hour's one
    const r = await c.callTool({ name: 'create_task', arguments: { title: 'Second' } });
    expect(r.isError).toBeFalsy();
    expect(asked).toEqual([
      'Hermes wants to change 1 task (New task “Second”); its ceiling is 1 an hour, and 0 are left. Allow this once?',
    ]);
    expect(await s.titled('Second')).toBe(1);
    expect(s.events.filter((e) => e.kind === 'call').map((e) => (e as { outcome: string }).outcome)).toEqual([
      'ok',
      'asked:ceiling',
      'ok',
    ]);
  });

  it('[AGENT-30] a no writes nothing, and isn’t asked again for the call', async () => {
    const s = await service();
    const { c, asked } = await client(s.port, era, { action: 'decline' });
    await c.callTool({ name: 'create_task', arguments: { title: 'First' } });
    const r = await c.callTool({ name: 'create_task', arguments: { title: 'Second' } });
    expect(r).toMatchObject({
      isError: true,
      content: [{ text: 'The person didn’t allow this call, so nothing was written.' }],
    });
    expect(asked).toHaveLength(1);
    expect(await s.titled('Second')).toBe(0);
    expect(s.events.at(-1)).toMatchObject({ kind: 'call', tool: 'create_task', outcome: 'refused:not-allowed' });
  });

  it('[AGENT-30] a client that can’t ask is refused, told how the person raises the ceiling', async () => {
    const s = await service();
    const { c } = await client(s.port, era);
    await c.callTool({ name: 'create_task', arguments: { title: 'First' } });
    const r = await c.callTool({ name: 'create_task', arguments: { title: 'Second' } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain('cinnabar-agent token set Hermes --ceiling <n>');
    expect(await s.titled('Second')).toBe(0);
  });
});

describe('[AGENT-30] a yes for fewer tasks than the call then changes', () => {
  it('[AGENT-30] is asked about again with the new count; the next yes lets it through', async () => {
    const runs: (number | undefined)[] = [];
    const growing: ServedTool = {
      definition: CREATE_TASK.definition,
      // a step that changes 3 tasks, then 5 once allowed 3: as when the account changed between the question and the call
      answer: async (_args, _token, o = {}) => {
        runs.push(o.allowed);
        const wouldChange = o.allowed === undefined ? 3 : 5;
        if (o.allowed !== undefined && o.allowed >= 5)
          return { result: { content: [{ type: 'text', text: 'done' }], structuredContent: done } };
        return {
          result: { content: [{ type: 'text', text: 'over' }], isError: true },
          refused: 'ceiling',
          ceiling: { wouldChange, remaining: 0 },
        };
      },
    };
    const token = { ...hermesToken, ceiling: 1 };
    const settings = { ...(readSettings('{}') as SettingsFile).read, tokens: [token] };
    const s = await startService({
      port: 0,
      settings: () => settings,
      tools: [growing],
      caughtUp: () => true,
      record: () => {},
    });
    stop = s.close;
    const { c, asked } = await client(s.port, 'modern', { action: 'accept', content: { allow: true } });
    const r = await c.callTool({ name: 'create_task', arguments: { title: 'Many' } });
    expect(r.isError).toBeFalsy();
    expect(asked.map((q) => q.match(/change (\d+) tasks/)?.[1])).toEqual(['3', '5']);
    expect(runs).toEqual([undefined, 3, 5]);
  });
});
