// Test support for the write tools: an account with a home time zone, its runner started, and a call to a tool as the
// service makes it (its arguments through the tool's schema, a done answer checked against its output schema).
import { seedNewAccount } from '@cinnabar/core';
import { createAgentRunner } from '@cinnabar/core/agent';
import { createTestCore, fixedClock } from '@cinnabar/core/testing';
import type { TokenEntry } from '../settings';
import { servedTools } from '../tools';

/** A token of `preset`, as the settings hold one. */
export const tokenOf = (preset: string): TokenEntry => ({
  id: 'id-hermes',
  name: 'Hermes',
  preset,
  ceiling: 100,
  remote: false,
  hash: 'unused',
  created: '2026-12-07T08:00:00.000Z',
  removed: null,
});

/** The served tools over a fresh account, called as `token`. */
export async function servedAccount(token: TokenEntry) {
  const t = createTestCore({ clock: fixedClock() });
  await seedNewAccount(t.ctx); // seeds the creating device's zone as the home time zone
  const runner = createAgentRunner({ storage: t.storage, clock: t.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  const tools = servedTools({ runner, sync: () => ({ upToDate: true, words: 'Synced.' }) });
  const call = async (name: string, args: Record<string, unknown>) => {
    const served = tools.find((s) => s.definition.tool.name === name);
    if (!served) throw new Error(`${name} isn’t served`);
    const answer = await served.answer(served.definition.input.parse(args), token);
    if (!answer.result.isError) served.definition.output.parse(answer.result.structuredContent);
    return answer;
  };
  return { t, call };
}

/** An answer's structured part. */
export const dataOf = (a: { result: { structuredContent?: unknown } }) =>
  a.result.structuredContent as Record<string, unknown>;
