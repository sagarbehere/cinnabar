// ADR 250: what `apps/agent` takes from core's agent (`@cinnabar/core/agent`), named as the package's barrel is (ADR 117).
export { AGENT_TOOLS, PRESET_NAMES, readPreset, type AgentTool } from './presets';
export { ceilingProblem, DEFAULT_CEILING } from './ceiling';
export { agentNameKey, agentNameProblem } from '../device';
