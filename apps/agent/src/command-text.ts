// [AGENT-31] [AGENT-30] A command as the person types it on the agent's machine, for every sentence that shows one: the
// command's name (`AGENT_COMMAND`), then the template's words as written, each value in it as a POSIX shell reads it
// back (`shellWord`), so a token named `my bot` is shown as one word and the command runs as shown.
import { AGENT_COMMAND } from '@cinnabar/core/app-info';
import { shellWord } from './install/steps';

/** `` agentCommand`token set ${name} --ceiling <n>` ``: the words as written, each `${value}` quoted for the shell. */
export function agentCommand(words: TemplateStringsArray, ...values: readonly string[]): string {
  const text = words.reduce(
    (out, word, i) => out + word + (i < values.length ? shellWord(values[i] as string) : ''),
    '',
  );
  return `${AGENT_COMMAND} ${text}`;
}
