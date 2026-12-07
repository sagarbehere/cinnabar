// [AGENT-30] ADR 250 decision 8, the spike's §5 and §6: past a token's ceiling, the person is asked
// through the client, never the model. The call answers *input required* with one yes/no question; the client asks the
// person and calls again with the answer (on a 2025-era session the SDK asks with a pushed question and calls again
// itself). The question's state is signed with a key made at start (a restart asks afresh), and bound to the token, the
// tool, the call's arguments, the count asked about and a nonce used once, for 10 minutes: an answer can't be replayed, moved to
// another call or token, or stretched to more tasks. Every failure is the call's refusal, recorded as any is.
import {
  ALLOW_FIELD_TEXT,
  ANSWER_NOT_THIS_CALL_TEXT,
  ceilingQuestion,
  ceilingRaiseText,
  NOT_ALLOWED_TEXT,
  type CeilingRefusal,
} from '@cinnabar/core/agent';
import {
  acceptedContent,
  CLIENT_CAPABILITIES_META_KEY,
  createRequestStateCodec,
  inputRequired,
  type ClientCapabilities,
  type InputRequiredResult,
  type ServerContext,
} from '@modelcontextprotocol/server';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { TokenEntry } from './settings';

/** [AGENT-30] The question's key in the call's input requests, and its one field. */
const ALLOW = 'allow';
const ALLOW_SCHEMA = z.object({ allow: z.boolean().describe(ALLOW_FIELD_TEXT) });
/** [AGENT-30] How long the person has to answer. */
const ANSWER_TTL_SECONDS = 10 * 60;

/** What the question's signed state binds the answer to. */
interface Asked {
  token: string;
  tool: string;
  args: string;
  count: number;
  nonce: string;
}

/** A call's arguments as one digest, its keys in order, so the same call reads the same however a client orders them. */
function digestOf(args: Record<string, unknown>): string {
  const ordered = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(ordered)
      : v !== null && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, ordered((v as Record<string, unknown>)[k])]),
          )
        : v;
  return createHash('sha256')
    .update(JSON.stringify(ordered(args)))
    .digest('base64url');
}

/** [AGENT-30] What a call's retry carries: nothing asked yet; the person's yes, for this many tasks; or a refusal. */
type Answer = { kind: 'none' } | { kind: 'allowed'; count: number } | { kind: 'refused'; text: string };

/** Whether the client said it can ask the person (a form question), on either revision. */
function canAsk(ctx: ServerContext, declared: ClientCapabilities | undefined): boolean {
  const envelope = ctx.mcpReq.envelope as Record<string, unknown> | undefined;
  const caps = (envelope?.[CLIENT_CAPABILITIES_META_KEY] as ClientCapabilities | undefined) ?? declared;
  return caps?.elicitation !== undefined;
}

/** [AGENT-30] The ceiling's question to the person, for the service's one process. */
export function createAsker(o: { now: () => number }) {
  const codec = createRequestStateCodec<Asked>({ key: randomBytes(32), ttlSeconds: ANSWER_TTL_SECONDS });
  /** Nonces answered, until their question would have expired. */
  const used = new Map<string, number>();
  const forget = () => {
    for (const [nonce, until] of used) if (until < o.now()) used.delete(nonce);
  };

  return {
    /** [AGENT-30] The person's answer this call carries, checked against everything its question was bound to. */
    answerOf: async (
      ctx: ServerContext,
      call: { token: TokenEntry; tool: string; args: Record<string, unknown> },
    ): Promise<Answer> => {
      const { token, tool, args } = call;
      const state = ctx.mcpReq.requestState<string>();
      if (state === undefined) return { kind: 'none' };
      let asked: Asked;
      try {
        asked = await codec.verify(state, ctx);
      } catch {
        return { kind: 'refused', text: ANSWER_NOT_THIS_CALL_TEXT }; // altered, too old or malformed: its reason unsaid
      }
      forget();
      if (asked.token !== token.id || asked.tool !== tool || asked.args !== digestOf(args) || used.has(asked.nonce))
        return { kind: 'refused', text: ANSWER_NOT_THIS_CALL_TEXT };
      used.set(asked.nonce, o.now() + ANSWER_TTL_SECONDS * 1000);
      const said = acceptedContent(ctx.mcpReq.inputResponses, ALLOW, ALLOW_SCHEMA);
      return said?.allow === true
        ? { kind: 'allowed', count: asked.count }
        : { kind: 'refused', text: NOT_ALLOWED_TEXT };
    },
    /**
     * [AGENT-30] The question for a call refused past the ceiling, bound to it; or, when the client can't ask, the
     * refusal with how the person raises the ceiling instead (null: answer `refused` as it is, with those words).
     */
    ask: async (
      ctx: ServerContext,
      call: {
        token: TokenEntry;
        tool: string;
        args: Record<string, unknown>;
        over: CeilingRefusal;
        declared: ClientCapabilities | undefined;
      },
    ): Promise<{ kind: 'question'; result: InputRequiredResult } | { kind: 'cannot'; text: string }> => {
      if (!canAsk(ctx, call.declared)) return { kind: 'cannot', text: ceilingRaiseText(call.token.name) };
      const asked: Asked = {
        token: call.token.id,
        tool: call.tool,
        args: digestOf(call.args),
        count: call.over.wouldChange,
        nonce: randomUUID(),
      };
      const result = inputRequired({
        inputRequests: {
          [ALLOW]: inputRequired.elicit({
            message: ceilingQuestion(call.token.name, call.over, call.token.ceiling),
            requestedSchema: ALLOW_SCHEMA,
          }),
        },
        requestState: await codec.mint(asked),
      });
      return { kind: 'question', result };
    },
  };
}

export type Asker = ReturnType<typeof createAsker>;
