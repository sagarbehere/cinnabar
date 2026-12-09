import { describe, expect, it } from 'vitest';
import { AGENT_COMMAND } from '@cinnabar/core/app-info';
import { parseArgs } from './args';
import { agentCommand } from './command-text';

/** A line split into words as a POSIX shell splits it: plain words, single-quoted runs and `'\''` (all `shellWord` writes). */
function shellWords(line: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (c === ' ') {
      if (word !== null) words.push(word);
      word = null;
    } else if (c === "'") {
      const end = line.indexOf("'", i + 1);
      word = (word ?? '') + line.slice(i + 1, end);
      i = end;
    } else if (c === '\\') {
      word = (word ?? '') + (line[++i] as string);
    } else word = (word ?? '') + c;
  }
  if (word !== null) words.push(word);
  return words;
}

describe('[AGENT-31] a command as shown to the person', () => {
  it('[AGENT-31] [AGENT-30] starts with the command; a value is quoted so the shell reads it back whole, a plain one as is', () => {
    expect(agentCommand`token set ${'Hermes'} --ceiling <n>`).toBe(`${AGENT_COMMAND} token set Hermes --ceiling <n>`);
    expect(agentCommand`token set ${'my bot'} --ceiling <n>`).toBe(`${AGENT_COMMAND} token set 'my bot' --ceiling <n>`);
    expect(agentCommand`join`).toBe(`${AGENT_COMMAND} join`);
  });

  it('[AGENT-31] [AGENT-30] [AGENT-44] what it shows runs as shown: the CLI reads back the token’s name, whatever it holds', () => {
    for (const name of ['Hermes', 'my bot', 'Bob’s agent', "it's", 'a\\b "c" $HOME', '-n']) {
      const set = shellWords(agentCommand`token set ${name} --ceiling 200`);
      expect(set[0]).toBe(AGENT_COMMAND);
      expect(parseArgs(set.slice(1))).toEqual({
        dir: undefined,
        command: expect.objectContaining({ kind: 'token-set', name, ceiling: '200' }),
      });
      const bridge = shellWords(agentCommand`bridge --token ${name}`);
      expect(parseArgs(bridge.slice(1))).toEqual({ dir: undefined, command: { kind: 'bridge', token: name } });
    }
  });
});
