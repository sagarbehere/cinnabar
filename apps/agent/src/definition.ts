// ADR 250 decisions 3 and 5 ([AGENT-03]): a tool as MCP lists it: one of core's tools (`AGENT_TOOLS`, its name and the
// preset that allows it) with its title, its description for the model, its input and output schemas and its hints.
import { AGENT_TOOLS, type AgentTool } from '@cinnabar/core/agent';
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

/** [AGENT-03] Core's tool of this name: a definition names one of core's tools, never one of its own. */
export function agentTool(name: string): AgentTool {
  const tool = AGENT_TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`${name} is none of core’s tools.`);
  return tool;
}
