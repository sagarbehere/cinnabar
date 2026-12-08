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
  TEST_STEPS,
  type TestCore,
} from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { AgentRunner } from '@cinnabar/core/agent';
import type { ToolAnswer } from './service';
import type { TokenEntry } from './settings';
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
 operations (`TEST_STEPS`), made through `stepping`, and the tools serve only reads and `undo` over it.
 */
type AccountOptions = { token?: TokenEntry; zone?: string | null; properties?: boolean };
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
  const tools = servedTools({ runner, sync: () => sync });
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
