// docs/generated/agent-tools.md: the agent's tools, generated from their definitions ([AGENT-08]): each one's preset,
// hints, description and its input and output schemas as the service lists them (JSON Schema).
import { z } from 'zod';
import { PRESET_NAMES } from '../../packages/core/src/agent/index';
import { TOOL_DEFINITIONS, type ToolDefinition } from '../../apps/agent/src/tools';

const json = (schema: z.ZodObject) => ['```json', JSON.stringify(z.toJSONSchema(schema), null, 2), '```'];

function toolSection(d: ToolDefinition): string[] {
  const hints = Object.entries(d.hints)
    .filter(([, on]) => on)
    .map(([hint]) => `\`${hint}\``);
  return [
    `## \`${d.tool.name}\`: ${d.title}`,
    '',
    `Preset: ${PRESET_NAMES[d.tool.preset]}. Hints: ${hints.join(', ') || 'none'}.`,
    '',
    d.description,
    '',
    'Input:',
    '',
    ...json(d.input),
    '',
    'Output:',
    '',
    ...json(d.output),
    '',
  ];
}

/** The document's body for `definitions` (the service's, by default). */
export function generateAgentTools(definitions: readonly ToolDefinition[] = TOOL_DEFINITIONS): string {
  if (definitions.length === 0)
    return 'No tools yet: the reads arrive with Phase 8’s unit 5, the writes with unit 6.\n';
  return definitions.flatMap(toolSection).join('\n');
}
