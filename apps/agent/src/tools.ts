// ADR 250 decisions 3 and 5 ([AGENT-03]): the tools the service offers, in core's order (`AGENT_TOOLS`).
// `docs/generated/agent-tools.md` is generated from this list ([AGENT-08]).
import { AGENT_TOOLS } from '@cinnabar/core/agent';
import type { ToolDefinition } from './definition';
import { GET_CONTEXT, LIST_PROPERTIES, LIST_TAGS, LIST_TRASH, LIST_VIEWS } from './reads/catalogues';
import { served, type ReadDeps } from './reads/read-tool';
import { GET_TASK, QUERY, RUN_VIEW } from './reads/tasks';
import type { ServedTool } from './service';
import { CREATE_TASK } from './writes/create-task';
import { DELETE_TAG, RENAME_TAG, UPDATE_PROPERTY } from './writes/organise';
import { DELETE_TASK, MOVE_TASK, MOVE_TO_VIEW, RESTORE_TASK } from './writes/moves';
import { COMPLETE_TASK, REOPEN_TASK, SKIP_OCCURRENCE } from './writes/task-status';
import { UNDO } from './writes/undo';
import { UPDATE_TASK } from './writes/update-task';
import { CREATE_VIEW, DELETE_VIEW, UPDATE_VIEW } from './writes/views';
import { servedWrite, type WriteTool } from './writes/write-tool';
import type { z } from 'zod';

export type { ToolDefinition } from './definition';

/** A write tool as the list holds it. */
function write<I extends z.ZodObject>(w: WriteTool<I>) {
  return { definition: w.definition, serve: (deps: ReadDeps) => servedWrite(w, deps) };
}

/** Every tool, each as the service serves it over the replica. */
const BUILT = [
  ...[GET_CONTEXT, LIST_VIEWS, RUN_VIEW, QUERY, GET_TASK, LIST_PROPERTIES, LIST_TAGS, LIST_TRASH].map((r) => ({
    definition: r.definition,
    serve: (deps: ReadDeps) => served(r, deps),
  })),
  write(CREATE_TASK),
  write(UNDO),
  write(UPDATE_TASK),
  write(COMPLETE_TASK),
  write(REOPEN_TASK),
  write(SKIP_OCCURRENCE),
  write(MOVE_TASK),
  write(MOVE_TO_VIEW),
  write(DELETE_TASK),
  write(RESTORE_TASK),
  write(CREATE_VIEW),
  write(UPDATE_VIEW),
  write(DELETE_VIEW),
  write(RENAME_TAG),
  write(DELETE_TAG),
  write(UPDATE_PROPERTY),
];

/** [AGENT-03] The tools, in core's order. */
const IN_ORDER = AGENT_TOOLS.flatMap((tool) => BUILT.filter((b) => b.definition.tool === tool));

/** [AGENT-03] The tools the service offers, in core's order. */
export const TOOL_DEFINITIONS: readonly ToolDefinition[] = IN_ORDER.map((b) => b.definition);

/** [AGENT-03] The tools as the service serves them over the replica. */
export const servedTools = (deps: ReadDeps): ServedTool[] => IN_ORDER.map((b) => b.serve(deps));
