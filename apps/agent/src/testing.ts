// The agent's tests: a token as the settings hold one, and an account its tools are served over, each tool called as
// the service calls it (its arguments through its input schema, a done answer held to its output schema).
import { seedNewAccount } from '@cinnabar/core';
import {
  addMockProperties,
  asServedRunner,
  createTestCore,
  fixedClock,
  homeZoneSet,
  startedAgentRunner,
  storedRows,
  TEST_STEPS,
  type TestCore,
} from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { onTestFinished } from 'vitest';
import type { AgentRunner } from '@cinnabar/core/agent';
import { Client } from '@modelcontextprotocol/client';
import { startService, type ServiceEvent, type ToolAnswer } from './service';
import { readSettings, type AgentSettings, type SettingsFile, type TokenEntry } from './settings';
import { hashSecret } from './tokens';
import { servedTools } from './tools';

/** A live token called `name`, of preset Look unless given; its secret `cin_<name>`. */
export const tokenEntry = (name = 'Hermes', o: Partial<TokenEntry> = {}): TokenEntry => ({
  id: `id-${name}`,
  name,
  preset: 'look',
  ceiling: 100,
  remote: false,
  hash: hashSecret(`cin_${name}`),
  created: '2026-12-07T10:00:00.000Z',
  removed: null,
  ...o,
});

/** The sync as a test's account reports it: up to date. */
export const sync = { upToDate: true, words: `Synced. Up to date since ${FIXTURE_TODAY}T09:00:00.000Z.` };

/** A call to a served tool, as `token` unless given another. */
export type Call = (name: string, args?: Record<string, unknown>, token?: TokenEntry) => Promise<ToolAnswer>;

/**
 * An account with its tools served over its runner, called as `o.token` (Look unless given). Seeded, its home time
 * zone `o.zone` (Europe/Berlin unless given); with `zone` null, an account none ever seeded (seeding sets the creating
 * device's zone), so it has none. `properties`: the mock properties too. `testSteps`: its runner's writes are the test's
 operations (`TEST_STEPS`), made through `stepping`, and the tools serve only reads and `undo` over it. `webApp`: the web
 * app's address the settings hold ([AGENT-49]).
 */
type AccountOptions = { token?: TokenEntry; zone?: string | null; properties?: boolean; webApp?: string };
export function servedAccount(
  o: AccountOptions & { testSteps: true },
): Promise<{ t: TestCore; call: Call; stepping: AgentRunner<typeof TEST_STEPS> }>;
export function servedAccount(o: AccountOptions): Promise<{ t: TestCore; call: Call; stepping: null }>;
export async function servedAccount(
  o: AccountOptions & { testSteps?: boolean },
): Promise<{ t: TestCore; call: Call; stepping: AgentRunner<typeof TEST_STEPS> | null }> {
  const t = createTestCore({ clock: fixedClock() });
  const zone = o.zone === undefined ? 'Europe/Berlin' : o.zone;
  if (zone !== null) {
    await seedNewAccount(t.ctx);
    await homeZoneSet(t, zone);
  }
  if (o.properties) await addMockProperties(t);
  // the zone set above, or none
  const stepping = o.testSteps ? await startedAgentRunner(t, { zone: null, steps: TEST_STEPS }) : null;
  const runner = stepping ? asServedRunner(stepping) : await startedAgentRunner(t, { zone: null });
  const tools = servedTools({ runner, sync: () => sync, update: () => null, webApp: () => o.webApp ?? null });
  const call: Call = async (name, args = {}, token = o.token ?? tokenEntry()) => {
    const served = tools.find((s) => s.definition.tool.name === name);
    if (!served) throw new Error(`${name} isn’t served`);
    const answer = await served.answer(served.definition.input.parse(args), token); // as the service checks it
    if (!answer.result.isError) served.definition.output.parse(answer.result.structuredContent); // its schema takes it
    return answer;
  };
  return { t, call, stepping };
}

/** The read tools' account: as claude (Look), with the mock properties, in Europe/Berlin unless given. */
export const readsAccount = (zone?: string | null) =>
  servedAccount({ token: tokenEntry('claude'), properties: true, ...(zone === undefined ? {} : { zone }) });

/** An answer's text, and its structured part. */
export const textOf = (a: ToolAnswer) => (a.result.content[0] as { text: string }).text;
export const dataOf = (a: ToolAnswer) => a.result.structuredContent as Record<string, unknown>;

/** [AGENT-30] Hermes, Capture, its secret `cin_hermes`, its ceiling 1 task an hour. */
export const hermesCapture = tokenEntry('Hermes', { preset: 'capture', ceiling: 1, hash: hashSecret('cin_hermes') });

/**
 * A seeded account served over HTTP on `port` (any, if 0), to the settings `holder` holds (Hermes alone, unless given):
 * the service's port and records, how many tasks have a title, and its close, which the test's end calls too.
 */
export async function servedOverHttp(o: { port?: number; holder?: { settings: AgentSettings } } = {}) {
  const t = createTestCore({ clock: fixedClock() });
  await seedNewAccount(t.ctx);
  const runner = await startedAgentRunner(t, { zone: null }); // the seeded zone
  const holder = o.holder ?? { settings: { ...(readSettings('{}') as SettingsFile).read, tokens: [hermesCapture] } };
  const events: ServiceEvent[] = [];
  const s = await startService({
    port: o.port ?? 0,
    settings: () => holder.settings,
    tools: servedTools({ runner, sync: () => sync, update: () => null, webApp: () => null }),
    caughtUp: () => true,
    record: (e) => void events.push(e),
  });
  const titled = async (title: string) => (await storedRows(t, 'task')).filter((r) => r['title'] === title).length;
  let closed = false;
  const close = async () => {
    if (closed) return; // a test that stopped it itself
    closed = true;
    await s.close();
  };
  onTestFinished(close);
  return { port: s.port, holder, events, titled, close };
}

/**
 * [AGENT-30] An MCP client of `era`, not yet connected, answering the person's question with `answer` (none: it can't
 * ask); the questions it was asked in `asked`. The test's end closes it.
 */
export function askingClient(era: 'modern' | 'legacy', answer?: { action: string; content?: unknown }) {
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
  onTestFinished(() => c.close());
  return { c, asked };
}
