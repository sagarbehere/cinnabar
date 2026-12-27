import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '../lib/temp-dir';
import { answerText, claudeArgs, claudeSession, streamEvents, userMessage, writesOf } from './assistant';

describe('the social cut’s assistant', () => {
  it('runs Claude with this agent as its only server, no built-in tool, nothing asked, nothing kept on disk', () => {
    const args = claudeArgs({ mcpConfig: '/tmp/x/mcp.json', model: 'sonnet' });
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after('--mcp-config')).toBe('/tmp/x/mcp.json');
    expect(args).toContain('--strict-mcp-config'); // the user's own servers (a real account's agent) left out
    expect(args).toContain('--no-chrome'); // a built-in server --strict-mcp-config keeps
    expect(after('--tools')).toBe(''); // no shell, no file edits: the repository and the machine out of reach
    expect(after('--allowedTools')).toBe('mcp__cinnabar__*');
    expect(after('--permission-mode')).toBe('dontAsk'); // anything else refused, whatever the user's settings say
    expect(args).toContain('--no-session-persistence'); // no transcript left under ~/.claude
    expect(after('--input-format')).toBe('stream-json'); // one process holds the conversation
    expect(after('--output-format')).toBe('stream-json'); // each tool call shown as it happens
    expect(args).not.toContain('--dangerously-skip-permissions');
    expect(args).not.toContain('--continue');
  });

  it('writes a request as stream-json reads a user message, one line', () => {
    expect(JSON.parse(userMessage('Add “X”.'))).toEqual({
      type: 'user',
      message: { role: 'user', content: [{ type: 'text', text: 'Add “X”.' }] },
    });
    expect(userMessage('a\nb').trimEnd()).not.toContain('\n');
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

  it('names the agent’s tools that wrote, from its own definitions: reads left out, undo and an unknown tool kept', () => {
    expect(writesOf(['mcp__cinnabar__get_context', 'mcp__cinnabar__query', 'mcp__cinnabar__create_task'])).toEqual([
      'create_task',
    ]);
    expect(writesOf(['mcp__cinnabar__undo', 'mcp__cinnabar__delete_task'])).toEqual(['undo', 'delete_task']);
    expect(writesOf(['mcp__cinnabar__something_new'])).toEqual(['something_new']); // not known as a read: a write
  });

  it('fails every request at once, with what Claude said, once the session has ended; and when Claude can’t start', async () => {
    using dir = tempDir('claude-stub');
    const stub = join(dir.path, 'claude');
    writeFileSync(stub, '#!/bin/sh\necho "no such model" >&2\nexit 3\n');
    chmodSync(stub, 0o755);
    const session = claudeSession({ mcpConfig: 'm', cwd: dir.path }, stub);
    await expect(session.ask('Add a task.', {})).rejects.toThrow('no such model');
    await expect(session.ask('Undo it.', {})).rejects.toThrow('no such model'); // at once, not a wait for a row
    await session.close();
    const missing = claudeSession({ mcpConfig: 'm', cwd: dir.path }, join(dir.path, 'nowhere'));
    await expect(missing.ask('Add a task.', {})).rejects.toThrow('ENOENT');
    await missing.close();
  });
});
