// The agent's tests: a token as the settings hold one, and an account its tools are served over, each tool called as
// the service calls it (its arguments through its input schema, a done answer held to its output schema).
import { seedNewAccount } from '@cinnabar/core';
import {
  addMockProperties,
  createTestCore,
  fixedClock,
  homeZoneSet,
  startedAgentRunner,
  type TestCore,
} from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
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
 * device's zone), so it has none. `properties`: the mock properties too.
 */
export async function servedAccount(
  o: { token?: TokenEntry; zone?: string | null; properties?: boolean } = {},
): Promise<{ t: TestCore; call: Call; runner: Awaited<ReturnType<typeof startedAgentRunner>> }> {
  const t = createTestCore({ clock: fixedClock() });
  const zone = o.zone === undefined ? 'Europe/Berlin' : o.zone;
  if (zone !== null) {
    await seedNewAccount(t.ctx);
    await homeZoneSet(t, zone);
  }
  if (o.properties) await addMockProperties(t);
  const runner = await startedAgentRunner(t, { zone: null }); // the zone set above, or none
  const tools = servedTools({ runner, sync: () => sync });
  const call: Call = async (name, args = {}, token = o.token ?? tokenEntry()) => {
    const served = tools.find((s) => s.definition.tool.name === name);
    if (!served) throw new Error(`${name} isn’t served`);
    const answer = await served.answer(served.definition.input.parse(args), token); // as the service checks it
    if (!answer.result.isError) served.definition.output.parse(answer.result.structuredContent); // its schema takes it
    return answer;
  };
  return { t, call, runner };
}

/** An answer's text, and its structured part. */
export const textOf = (a: ToolAnswer) => (a.result.content[0] as { text: string }).text;
export const dataOf = (a: ToolAnswer) => a.result.structuredContent as Record<string, unknown>;
