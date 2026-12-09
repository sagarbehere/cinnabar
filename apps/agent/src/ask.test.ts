// [AGENT-30] The ceiling's question: an answer belongs to its one call and its token, is used once, and expires; only a
// yes allows the call, and only for the tasks the person was asked about.
import type { ServerContext } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsker } from './ask';
import { tokenEntry } from './testing';

const hermes = tokenEntry('Hermes', { preset: 'capture' });
const args = { title: 'Plan trip', request_id: 'r1' };
const over = { step: { tasks: 240, bytes: 30_000 }, tasks: { remaining: 40 } };
const canAsk = { elicitation: { form: {} } };

/** A handler's context as the SDK gives it: the question's state and the person's answer, when the call carries them. */
function ctxOf(o: { state?: string; answer?: unknown } = {}): ServerContext {
  return {
    mcpReq: {
      requestState: () => o.state,
      inputResponses: o.answer === undefined ? undefined : { allow: o.answer },
      envelope: undefined,
    },
  } as unknown as ServerContext;
}
const yes = { action: 'accept', content: { allow: true } };

/** The question asked for `args` past the ceiling: its signed state. */
async function asked(asker: ReturnType<typeof createAsker>, token = hermes): Promise<string> {
  const q = await asker.ask(ctxOf(), { token, tool: 'create_task', args, over, declared: canAsk });
  if (q.kind === 'cannot') throw new Error('the client can ask');
  return q.result.requestState as string;
}

afterEach(() => vi.useRealTimers());

describe('[AGENT-30] the ceiling’s question', () => {
  it('[AGENT-30] asks in the app’s words, with the numbers; a client that can’t ask is told how the person raises the ceiling', async () => {
    const asker = createAsker({ now: Date.now });
    const q = await asker.ask(ctxOf(), { token: hermes, tool: 'create_task', args, over, declared: canAsk });
    expect(JSON.stringify(q)).toContain(
      'Hermes wants to change 240 tasks; its ceiling is 100 an hour, and 40 are left. Allow this once?',
    );
    expect(await asker.ask(ctxOf(), { token: hermes, tool: 'create_task', args, over, declared: {} })).toEqual({
      kind: 'cannot',
      text: expect.stringContaining('cinnabar-agent token set Hermes --ceiling <n>'),
    });
    // a name the shell would split is shown quoted, so the command runs as shown
    const myBot = { ...hermes, name: 'my bot' };
    expect(await asker.ask(ctxOf(), { token: myBot, tool: 'create_task', args, over, declared: {} })).toEqual({
      kind: 'cannot',
      text: expect.stringContaining("cinnabar-agent token set 'my bot' --ceiling <n>"),
    });
  });

  it('[AGENT-30] asks a client whose elicitation offers a form, or names no mode; one offering only a URL is told the command', async () => {
    const asker = createAsker({ now: Date.now });
    const kind = async (declared: object) =>
      (await asker.ask(ctxOf(), { token: hermes, tool: 'create_task', args, over, declared })).kind;
    expect(await kind({ elicitation: { form: {} } })).toBe('question');
    expect(await kind({ elicitation: {} })).toBe('question');
    expect(await kind({ elicitation: { form: {}, url: {} } })).toBe('question');
    expect(await kind({ elicitation: { url: {} } })).toBe('cannot');
    expect(await kind({})).toBe('cannot');
  });

  it('[AGENT-30] [AGENT-45] a yes allows this call for the tasks and bytes asked about, once; a call with no state has none', async () => {
    const asker = createAsker({ now: Date.now });
    expect(await asker.answerOf(ctxOf(), { token: hermes, tool: 'create_task', args: args })).toEqual({ kind: 'none' });
    const state = await asked(asker);
    expect(
      await asker.answerOf(ctxOf({ state, answer: yes }), {
        token: hermes,
        tool: 'create_task',
        args: { request_id: 'r1', title: 'Plan trip' },
      }),
    ).toEqual({
      kind: 'allowed',
      allowed: { tasks: 240, bytes: 30_000 },
    }); // the same call, its keys in another order
    expect(
      await asker.answerOf(ctxOf({ state, answer: yes }), { token: hermes, tool: 'create_task', args: args }),
    ).toMatchObject({ kind: 'refused' }); // replayed
  });

  it('[AGENT-30] an answer to another call or tool, from another token, altered, or too old allows nothing', async () => {
    const asker = createAsker({ now: Date.now });
    const notThis = { kind: 'refused', text: expect.stringContaining('doesn’t belong to this call') };
    expect(
      await asker.answerOf(ctxOf({ state: await asked(asker), answer: yes }), {
        token: hermes,
        tool: 'create_task',
        args: { ...args, title: 'Other' },
      }),
    ).toEqual(notThis);
    expect(
      await asker.answerOf(ctxOf({ state: await asked(asker), answer: yes }), {
        token: { ...hermes, id: 'id-claude' },
        tool: 'create_task',
        args,
      }),
    ).toEqual(notThis);
    const moved = await asked(asker);
    expect(
      await asker.answerOf(ctxOf({ state: moved, answer: yes }), { token: hermes, tool: 'update_task', args }),
    ).toEqual(notThis);
    const state = await asked(asker);
    expect(
      await asker.answerOf(ctxOf({ state: `${state.slice(0, -2)}xx`, answer: yes }), {
        token: hermes,
        tool: 'create_task',
        args,
      }),
    ).toEqual(notThis);
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
    const old = await asked(asker);
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(
      await asker.answerOf(ctxOf({ state: old, answer: yes }), { token: hermes, tool: 'create_task', args: args }),
    ).toEqual(notThis);
  });

  it('[AGENT-30] a no, a closed question or an unticked box is a refusal, never asked again for this call', async () => {
    const asker = createAsker({ now: Date.now });
    for (const answer of [
      { action: 'decline' },
      { action: 'cancel' },
      { action: 'accept', content: { allow: false } },
      'garbage',
    ])
      expect(
        await asker.answerOf(ctxOf({ state: await asked(asker), answer }), {
          token: hermes,
          tool: 'create_task',
          args,
        }),
      ).toEqual({
        kind: 'refused',
        text: 'The person didn’t allow this call, so nothing was written.',
      });
  });
});
