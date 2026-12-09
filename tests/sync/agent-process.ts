// The agent run as its own process in a test: `serve` started by a command (the repository's `tsx`, or a download's own
// Node), resolved once it says where it serves; its settings on a free port; a client connected to it.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { writePrivateFile } from '../../apps/agent/src/folder';
import { installationFiles } from '../../apps/agent/src/installation';
import { readSettings, settingsText, type SettingsFile } from '../../apps/agent/src/settings';

/** A port no one listens on now. */
const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });

/** A running `serve`: the address it said, what it printed so far, and how to stop it (its exit code). */
export interface Served {
  address: string;
  output: () => string;
  stop: () => Promise<number | null>;
}

/** `command args…` (a `serve`) as a child process: resolves once it says where it serves; rejects if it ends first. */
export function serveProcess(command: string, args: readonly string[], cwd?: string): Promise<Served> {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...(cwd ? { cwd } : {}) });
  let printed = '';
  // 'close', not 'exit': its output is read whole by then, so what a test checks in `output()` is all it printed
  const ended = new Promise<number | null>((resolve) => child.on('close', (code) => resolve(code)));
  child.stderr.on('data', (d: Buffer) => (printed += d.toString()));
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    return ended;
  };
  return new Promise((resolve, reject) => {
    child.stdout.on('data', (d: Buffer) => {
      printed += d.toString();
      const address = /Serving at (\S+)/.exec(printed)?.[1];
      if (address) resolve({ address, output: () => printed, stop });
    });
    child.on('close', (code) => reject(new Error(`serve ended (${code}): ${printed}`))); // after it said where: no effect
  });
}

/** An installation's settings given a free port, so its `serve` never meets another test's. */
export async function onFreePort(dir: string): Promise<void> {
  const files = installationFiles(dir);
  // a test's setup, before any command or service runs on the folder: nothing else holds its settings
  const settings = readSettings(readFileSync(files.settings, 'utf8')) as SettingsFile;
  writePrivateFile(files.settings, settingsText({ ...settings.stored, port: await freePort() }));
}

/** An MCP client connected to `address` as Claude Code connects, with `secret` as its Bearer token. */
export async function connectedClient(address: string, secret: string): Promise<Client> {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(address), {
      requestInit: { headers: { authorization: `Bearer ${secret}` } },
    }),
  );
  return client;
}
