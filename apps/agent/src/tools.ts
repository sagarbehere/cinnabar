// ADR 250 decisions 3 and 5 ([AGENT-03]): the tools the service offers, in core's order (`AGENT_TOOLS`).
// `docs/generated/agent-tools.md` is generated from this list ([AGENT-08]).
import type { ToolDefinition } from './definition';
import { GET_CONTEXT, LIST_PROPERTIES, LIST_TAGS, LIST_TRASH, LIST_VIEWS } from './reads/catalogues';
import { served, type ReadDeps } from './reads/read-tool';
import { GET_TASK, QUERY, RUN_VIEW } from './reads/tasks';
import type { ServedTool } from './service';

export type { ToolDefinition } from './definition';

/** [AGENT-03] The read tools, in core's order; each write arrives with unit 6. */
const READS = [GET_CONTEXT, LIST_VIEWS, RUN_VIEW, QUERY, GET_TASK, LIST_PROPERTIES, LIST_TAGS, LIST_TRASH] as const;

/** [AGENT-03] The tools the service offers, in core's order. */
export const TOOL_DEFINITIONS: readonly ToolDefinition[] = READS.map((r) => r.definition);

/** [AGENT-03] The tools as the service serves them over the replica. */
export const servedTools = (deps: ReadDeps): ServedTool[] => READS.map((r) => served(r, deps));
