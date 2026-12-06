// ADR 250 decisions 3, 6 and 14: the agent's tools and the presets that allow them, the one list ([AGENT-03],
// [AGENT-29]): the spec's table is held to it, the tool listing (unit 5) and the step runner (4i) read it.

import { APP_DISPLAY_NAME } from '../app-info';

/** [AGENT-29] A token's preset, from safe to far-reaching; each allows the tools of those before it too. */
export type Preset = 'look' | 'capture' | 'assistant' | 'organiser';

/** [AGENT-29] The presets in order, each including those before it. */
export const PRESETS: readonly Preset[] = ['look', 'capture', 'assistant', 'organiser'];

/** [AGENT-29] A preset as the person and the refusal name it. */
export const PRESET_NAMES: Readonly<Record<Preset, string>> = {
  look: 'Look',
  capture: 'Capture',
  assistant: 'Assistant',
  organiser: 'Organiser',
};

/** [AGENT-03] A tool: its name, the first preset that allows it, and whether a call is a step (writes, kept for undo, counted). */
export interface AgentTool {
  name: string;
  preset: Preset;
  step: boolean;
}

const tools = (preset: Preset, step: boolean, ...names: string[]): AgentTool[] =>
  names.map((name) => ({ name, preset, step }));

/** [AGENT-03] The 24 tools, by preset (decision 6). `undo` writes but is no step of its own: never kept, never counted. */
export const AGENT_TOOLS: readonly AgentTool[] = [
  ...tools(
    'look',
    false,
    'get_context',
    'list_views',
    'run_view',
    'query',
    'get_task',
    'list_properties',
    'list_tags',
    'list_trash',
  ),
  ...tools('capture', true, 'create_task'),
  ...tools('capture', false, 'undo'),
  ...tools(
    'assistant',
    true,
    'update_task',
    'move_task',
    'move_to_view',
    'complete_task',
    'reopen_task',
    'skip_occurrence',
    'delete_task',
    'restore_task',
  ),
  ...tools(
    'organiser',
    true,
    'create_view',
    'update_view',
    'delete_view',
    'rename_tag',
    'delete_tag',
    'update_property',
  ),
];

/** [AGENT-29] A preset as stored in a token's settings, or null for one this version doesn't know (a newer version's, a hand edit). */
export const readPreset = (stored: unknown): Preset | null =>
  PRESETS.includes(stored as Preset) ? (stored as Preset) : null;

/** [AGENT-29] The tools a preset allows: its own and those of every preset before it. */
export const toolsOf = (preset: Preset): AgentTool[] =>
  AGENT_TOOLS.filter((t) => PRESETS.indexOf(t.preset) <= PRESETS.indexOf(preset));

/**
 * [AGENT-29] Why a token whose stored preset is `stored` may not call `tool`, naming the preset it needs, or null when it
 * may. A preset this version can't read allows nothing.
 */
export function presetRefusal(stored: unknown, tool: AgentTool): string | null {
  const preset = readPreset(stored);
  if (preset === null)
    return `This token’s preset can’t be read by this version of ${APP_DISPLAY_NAME}, so it allows no tool.`;
  if (toolsOf(preset).includes(tool)) return null;
  return `This token’s preset, ${PRESET_NAMES[preset]}, doesn’t include ${tool.name}: it needs ${PRESET_NAMES[tool.preset]}.`;
}
