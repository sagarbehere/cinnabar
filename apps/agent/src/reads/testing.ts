// The read tools' tests: an account on core's test storage, its runner started, and each tool called as the service
// calls it, its structured result held to its output schema.
import { createAgentRunner } from '@cinnabar/core/agent';
import { seedNewAccount } from '@cinnabar/core';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { addMockProperties, createTestCore, fixedClock, homeZoneSet, type TestCore } from '@cinnabar/core/testing';
import type { TokenEntry } from '../settings';
import { servedTools } from '../tools';
import type { ToolAnswer } from '../service';

const token: TokenEntry = {
  id: 'tok-1',
  name: 'claude',
  preset: 'look',
  ceiling: 100,
  remote: false,
  hash: 'unused',
  created: `${FIXTURE_TODAY}T08:00:00.000Z`,
  removed: null,
};
export const sync = { upToDate: true, words: `Synced. Up to date since ${FIXTURE_TODAY}T09:00:00.000Z.` };

/**
 * A seeded account in `zone`, its runner started; with `zone` null, an account none ever seeded (seeding sets the
 * creating device's zone), so it has no home time zone.
 */
export async function account(zone: string | null = 'Europe/Berlin'): Promise<{ t: TestCore; call: Call }> {
  const t = createTestCore({ clock: fixedClock() });
  if (zone !== null) {
    await seedNewAccount(t.ctx);
    await homeZoneSet(t, zone);
  }
  await addMockProperties(t);
  const runner = createAgentRunner({ storage: t.storage, clock: t.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  const tools = servedTools({ runner, sync: () => sync });
  const call: Call = async (name, args = {}) => {
    const served = tools.find((s) => s.definition.tool.name === name)!;
    const answer = await served.answer(args, token);
    if (!answer.result.isError) served.definition.output.parse(answer.result.structuredContent); // its schema takes it
    return answer;
  };
  return { t, call };
}
export type Call = (name: string, args?: Record<string, unknown>) => Promise<ToolAnswer>;

export const textOf = (a: ToolAnswer) => (a.result.content[0] as { text: string }).text;
export const data = (a: ToolAnswer) => a.result.structuredContent as Record<string, unknown>;
