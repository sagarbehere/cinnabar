import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_TOOLS } from '@cinnabar/core/agent';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { generateAgentTools } from '../../scripts/docs-gen/agent-tools';
import { REPO_ROOT } from '../../scripts/lib/paths';

describe('the generated list of the agent’s tools', () => {
  it('[AGENT-08] docs/generated/agent-tools.md matches the tools’ definitions', () => {
    const committed = readFileSync(join(REPO_ROOT, 'docs/generated/agent-tools.md'), 'utf8');
    expect(committed).toContain(generateAgentTools());
  });

  it('[AGENT-08] gives each tool its preset, its hints and both schemas', () => {
    const tool = AGENT_TOOLS.find((t) => t.name === 'get_task')!;
    const doc = generateAgentTools([
      {
        tool,
        title: 'Read a task',
        description: 'Reads one task.',
        input: z.object({ id: z.string() }),
        output: z.object({ title: z.string() }),
        hints: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
    ]);
    expect(doc).toContain('## `get_task`: Read a task');
    expect(doc).toContain('Preset: Look. Hints: `readOnlyHint`, `idempotentHint`.');
    expect(doc).toContain('"id": {\n      "type": "string"');
    expect(doc).toContain('"title": {\n      "type": "string"');
  });
});
