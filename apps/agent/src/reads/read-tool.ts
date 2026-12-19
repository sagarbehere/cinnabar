// [AGENT-03] [AGENT-20] [AGENT-15] What every read tool shares: its read runs as a job of the agent's one queue, so it
// never sees a repair half done, and one that reads tasks, dates or counts refuses while the account has no home time
// zone, checked in that job, with the zone the job runs in.
import type { CoreContext } from '@cinnabar/core';
import { homeZoneRefusal, type AgentRunner, type AgentSync, type AgentUpdate } from '@cinnabar/core/agent';
import type { z } from 'zod';
import { refusalOf } from '../answer';
import type { ServedTool, ToolAnswer } from '../service';
import type { TokenEntry } from '../settings';
import type { ToolDefinition } from '../definition';

/** What the read tools read through: the replica's runner, its sync, and the check for a newer agent. */
export interface ReadDeps {
  runner: AgentRunner;
  /** [AGENT-36] The replica's sync now. */
  sync: () => AgentSync;
  /** [AGENT-46] A newer agent the daily check found; null when none (or the check is off). */
  update: () => AgentUpdate | null;
  /** [AGENT-49] The web app's address as the settings hold it now; null when the agent isn't told it. */
  webApp: () => string | null;
}

/** A read tool: its definition, and its read, given the call's arguments as its input schema took them. */
export interface ReadTool<I extends z.ZodObject> {
  definition: ToolDefinition & { input: I };
  read: (ctx: CoreContext, args: z.infer<I>, call: { token: TokenEntry; deps: ReadDeps }) => Promise<ToolAnswer>;
}

/** [AGENT-03] A read tool as the service serves it, over `deps`. */
export function served<I extends z.ZodObject>(tool: ReadTool<I>, deps: ReadDeps): ServedTool {
  return {
    definition: tool.definition,
    answer: (args, token) =>
      deps.runner.read(async (ctx) => {
        const refusal = homeZoneRefusal(tool.definition.tool, deps.runner.zone());
        if (refusal !== null) return { result: refusalOf(refusal), refused: 'home-zone' };
        return tool.read(ctx, args as z.infer<I>, { token, deps }); // the service checked them against `input`
      }, 'An agent’s read'),
  };
}

/** [AGENT-03] Every read tool's hints: it changes nothing, reads only the account (decision 5). */
export const READ_HINTS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;
