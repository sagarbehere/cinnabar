import { AGENT_TOOLS } from '@cinnabar/core/agent';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { TOOL_DEFINITIONS } from './tools';
import { DELETE_TASK_INPUT, RESTORE_TASK_INPUT } from './writes/moves';
import { writeHints, stepTool } from './writes/write-tool';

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

describe('[AGENT-27] a step tool’s schema', () => {
  it('[AGENT-27] must take exactly its own step’s input: another tool’s, one missing a field or one with another, won’t compile', () => {
    const made = <I extends z.ZodObject>(input: I) => ({
      title: 't',
      description: 'd',
      input,
      output: z.object({}),
      hints: writeHints(false),
    });
    expect(stepTool('delete_task', made(DELETE_TASK_INPUT)).definition.tool.name).toBe('delete_task');
    // @ts-expect-error restore_task's schema is not delete_task's input
    stepTool('delete_task', made(RESTORE_TASK_INPUT));
    // @ts-expect-error a schema without the step's fields
    stepTool('delete_task', made(z.strictObject({})));
    // @ts-expect-error a schema with a field the step doesn't take
    stepTool('delete_task', made(DELETE_TASK_INPUT.extend({ extra: z.string() })));
  });
});
