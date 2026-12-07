import { AGENT_TOOLS } from '@cinnabar/core/agent';
import { describe, expect, it } from 'vitest';
import { TOOL_DEFINITIONS } from './tools';

describe('the tools the service lists', () => {
  it('[AGENT-03] are exactly core’s 24 tools, each once, in core’s order, with its preset', () => {
    expect(TOOL_DEFINITIONS.map((d) => d.tool)).toEqual(AGENT_TOOLS);
    expect(AGENT_TOOLS).toHaveLength(24);
  });
});

describe('the read tools', () => {
  it('[AGENT-03] change nothing and read only the account: every hint says so (decision 5)', () => {
    const reads = TOOL_DEFINITIONS.filter((d) => d.tool.preset === 'look');
    expect(reads.length).toBeGreaterThan(0);
    for (const d of reads)
      expect(d.hints).toEqual({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
  });
});

describe('the write tools', () => {
  const writes = TOOL_DEFINITIONS.filter((d) => d.tool.preset !== 'look');

  it('[AGENT-03] write, and read only the account: no hint says otherwise (decision 5)', () => {
    expect(writes.length).toBeGreaterThan(0);
    for (const d of writes)
      expect(d.hints).toMatchObject({ readOnlyHint: false, idempotentHint: false, openWorldHint: false });
  });

  it('[AGENT-10] [AGENT-27] refuse a field they don’t take, naming it, rather than dropping it', () => {
    for (const d of writes) {
      const parsed = d.input.safeParse({ due: 'fri' });
      expect(parsed.success, d.tool.name).toBe(false);
      expect(JSON.stringify(parsed.error?.issues)).toContain('due');
    }
  });
});
