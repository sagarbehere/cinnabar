// The person's terminal, as the command line's commands talk to it (`commands.ts`' `Terminal`): lines out, a phrase typed
// with the echo off (or read from standard input), a yes-or-no question, a line asked for.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import type { Terminal } from './commands';

/** All of standard input, as text. */
async function standardInput(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/** [AGENT-33] A line typed with nothing shown, so the phrase is never on the screen or in a terminal's scrollback. */
async function typedUnseen(prompt: string): Promise<string> {
  if (!process.stdin.isTTY)
    throw new Error('Type the phrase in a terminal, or give it on standard input with --phrase-stdin.');
  const unseen = new Writable({ write: (_chunk, _encoding, done) => done() });
  const line = createInterface({ input: process.stdin, output: unseen, terminal: true });
  process.stdout.write(prompt);
  try {
    return await line.question('');
  } finally {
    line.close();
    process.stdout.write('\n');
  }
}

/** [AGENT-31] The exit code of a command whose reader closed: a broken pipe's, as Unix tools end on SIGPIPE (128 + 13). */
export const READER_CLOSED_EXIT = 141;

/**
 * [AGENT-31] A command's output that stops being read (`| head -1`, `| true`) ends the process quietly, with the broken
 * pipe's exit code: no stack trace, and never a success, since a command that changed something (`token add`, its secret
 * not delivered) may not have said all it had to. Any other failure to write is thrown, as an unhandled one would be.
 */
export function endWhenReaderCloses(stream: Pick<NodeJS.WriteStream, 'on'>, exit: (code: number) => void): void {
  stream.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code !== 'EPIPE') throw e;
    exit(READER_CLOSED_EXIT);
  });
}

/** The process's own terminal. */
export const processTerminal: Terminal = {
  out: (line) => void process.stdout.write(`${line}\n`),
  note: (line) => void process.stderr.write(`${line}\n`),
  secret: async (prompt, fromStdin) => {
    if (!fromStdin) return typedUnseen(prompt);
    // [AGENT-33] typed at a terminal, standard input would show it: it is for a file or a pipe
    if (process.stdin.isTTY)
      throw new Error('--phrase-stdin reads a file or a pipe: leave it out to type the phrase unseen.');
    return standardInput();
  },
  ask: async (question) => {
    if (!process.stdin.isTTY) return null; // [AGENT-47] a pipe or a file: nobody to ask
    const line = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await line.question(question);
    } finally {
      line.close();
    }
  },
  confirm: async (question) => {
    const line = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return /^y(es)?$/i.test((await line.question(question)).trim());
    } finally {
      line.close();
    }
  },
};
