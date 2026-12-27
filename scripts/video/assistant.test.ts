import { describe, expect, it } from 'vitest';
import { answerText, claudeArgs, streamEvents } from './assistant';

describe('the social cut’s assistant', () => {
  it('asks Claude with this agent as its only server, no built-in tool, and only the agent’s tools allowed', () => {
    const args = claudeArgs({ prompt: 'Add a task', mcpConfig: '/tmp/x/mcp.json', model: 'sonnet' });
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(args.slice(0, 2)).toEqual(['-p', 'Add a task']);
    expect(after('--mcp-config')).toBe('/tmp/x/mcp.json');
    expect(args).toContain('--strict-mcp-config'); // the user's own servers (a real account's agent) left out
    expect(after('--tools')).toBe(''); // no shell, no file edits: the repository and the machine out of reach
    expect(after('--allowedTools')).toBe('mcp__cinnabar__*');
    expect(after('--output-format')).toBe('stream-json'); // each tool call shown as it happens
    expect(args).not.toContain('--dangerously-skip-permissions');
    expect(args).not.toContain('--continue');
    expect(claudeArgs({ prompt: 'Undo it', mcpConfig: 'm', model: 'sonnet', resume: true })).toContain('--continue');
  });

  it('reads the stream: each tool call by name, the answer; a failed run refused', () => {
    const call =
      '{"type":"assistant","message":{"content":[{"type":"text","text":"x"},{"type":"tool_use","name":"mcp__cinnabar__create_task","input":{"title":"A"}}]}}';
    expect(streamEvents(call)).toEqual([{ kind: 'tool', name: 'mcp__cinnabar__create_task', input: { title: 'A' } }]);
    expect(streamEvents('{"type":"result","is_error":false,"result":"Added."}')).toEqual([
      { kind: 'answer', text: 'Added.' },
    ]);
    expect(streamEvents('{"type":"system","subtype":"init"}')).toEqual([]);
    expect(streamEvents('')).toEqual([]);
    expect(() => streamEvents('{"type":"result","is_error":true,"result":"boom"}')).toThrow('claude failed');
  });

  it('shows the first paragraph of the answer without Markdown’s emphasis, and a long one’s first sentence', () => {
    expect(answerText('I added **Renew passport**, due `Friday`.\n\nAnything else?\n')).toBe(
      'I added Renew passport, due Friday.',
    );
    expect(answerText(`I added it. ${'More words follow here. '.repeat(6)}`)).toBe('I added it.');
  });
});
