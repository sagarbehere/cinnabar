// ADR 250 decisions 3 and 5 ([AGENT-03]): the agent's tools as MCP lists them: each one of core's tools (`AGENT_TOOLS`,
// its name and the preset that allows it) with its title, its description for the model, its input and output schemas
// and its annotations. `docs/generated/agent-tools.md` is generated from this list ([AGENT-08]).
import type { AgentTool } from '@cinnabar/core/agent';
import type { z } from 'zod';

/** MCP's hints about a tool's effect (decision 5): every tool carries all four. */
interface ToolHints {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  /** Whether it reaches beyond the account's own data: never, for these tools. */
  openWorldHint: boolean;
}

/** [AGENT-03] A tool as the service lists it. */
export interface ToolDefinition {
  /** Core's tool: its name and preset ([AGENT-29]). */
  tool: AgentTool;
  title: string;
  /** For the model: what it does, when to use it, what it refuses. */
  description: string;
  input: z.ZodObject;
  output: z.ZodObject;
  hints: ToolHints;
}

/** [AGENT-03] The tools the service offers, in core's order; each read arrives with unit 5, each write with unit 6. */
export const TOOL_DEFINITIONS: readonly ToolDefinition[] = [];
