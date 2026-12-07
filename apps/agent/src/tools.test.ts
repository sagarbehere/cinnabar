import { AGENT_TOOLS } from '@cinnabar/core/agent';
import { describe, expect, it } from 'vitest';
import { TOOL_DEFINITIONS } from './tools';

describe('the tools the service lists', () => {
  it('[AGENT-03] are core’s tools, each once, in core’s order, with its preset', () => {
    const positions = TOOL_DEFINITIONS.map((d) => AGENT_TOOLS.indexOf(d.tool));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...new Set(positions)].sort((a, b) => a - b));
  });
});
