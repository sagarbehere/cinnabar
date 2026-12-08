import { builtinViewId } from '../../packages/core/src/ids';
import { localIsoDate, systemClock } from '../../packages/core/src/clock';
import { homeTimeZone } from '../../packages/core/src/settings';
import { fixedClock } from '../../packages/core/src/testing';
import { seedNewAccount } from '../../packages/core/src/views';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCommand } from '../../apps/agent/src/commands';
import { CONTROL_PATH_MAX_BYTES } from '../../apps/agent/src/control';
import { NOT_RUNNING_TEXT } from '../../packages/core/src/agent/words';
import { writePrivateFile } from '../../apps/agent/src/folder';
import { installationFiles, joinAccount } from '../../apps/agent/src/installation';
import { readSettings, settingsText, type SettingsFile } from '../../apps/agent/src/settings';
import { REPLICA_TEST_MS } from '../../scripts/lib/paths';
import { testDirWithin } from '../setup/test-dir';
import { replicas, type Replicas } from './harness';

// [AGENT-09] (its read half) [AGENT-01] [AGENT-34] ADR 250: `cinnabar-agent serve` as its own process, on an installation
// joined to an account another device made, reached as Claude Code reaches it (a Bearer token over Streamable HTTP):
// `run_view` on Today and `get_task` answer the account's tasks, and nothing the process prints or keeps holds their text.

const MARKER = 'cinnamon';
let sync: Replicas | undefined;
let stopServe: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stopServe?.();
  await sync?.close();
  [sync, stopServe] = [undefined, undefined];
});

/** A port no one listens on now. */
const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });

/** `serve` in a child process: resolves once it says where it serves, with what it printed so far and how to stop it. */
function serveProcess(dir: string): Promise<{ output: () => string; stop: () => Promise<number | null> }> {
  const child = spawn(join('node_modules', '.bin', 'tsx'), ['apps/agent/src/cli.ts', 'serve', '--dir', dir], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let printed = '';
  const ended = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  child.stdout.on('data', (d: Buffer) => (printed += d.toString()));
  child.stderr.on('data', (d: Buffer) => (printed += d.toString()));
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    return ended;
  };
  return new Promise((resolve, reject) => {
    child.stdout.on('data', () => {
      if (printed.includes('Serving at')) resolve({ output: () => printed, stop });
    });
    child.on('exit', (code) => reject(new Error(`serve ended (${code}): ${printed}`))); // after it said where: no effect
  });
}

describe('[AGENT-09] the agent served as its own process', () => {
  it('[AGENT-09] [AGENT-01] [AGENT-34] [AGENT-28] answers run_view and get_task over HTTP, and the person’s undo by its socket; nothing it prints or keeps holds task text', async () => {
    sync = await replicas(['mac']);
    const mac = sync.devices['mac']!;
    await seedNewAccount(mac.ctx);
    // today as the served agent reads it: the machine's clock in the account's home time zone, which seeding set
    const today = localIsoDate(systemClock.now(), (await homeTimeZone(mac.ctx))!);
    const id = await mac.task({
      title: `Pick up the ${MARKER}`,
      notes: `The ${MARKER} jar`,
      tags: [MARKER],
      do_date: today,
    });
    await sync.settled();
    const dir = testDirWithin('agent-serve', CONTROL_PATH_MAX_BYTES - '/control.sock'.length); // a socket's path is short
    const quiet = { warn: () => {} };
    const options = { uid: process.getuid!(), clock: fixedClock(), logger: quiet };
    await joinAccount(
      { dir, phrase: sync.mnemonic, relay: sync.relay.url, name: 'Studio agent' },
      { ...options, waitMs: REPLICA_TEST_MS / 2, isolated: true },
    );
    const files = installationFiles(dir);
    const settings = readSettings(readFileSync(files.settings, 'utf8')) as SettingsFile;
    writePrivateFile(files.settings, settingsText({ ...settings.stored, port: await freePort() }));
    const said: string[] = [];
    const terminal = { out: (l: string) => void said.push(l), secret: async () => '', confirm: async () => false };
    const token = join(dir, 'claude.token');
    await runCommand(
      { kind: 'token-add', name: 'claude', preset: 'look', ceiling: undefined, remote: false, out: token },
      { dir, ...options, terminal, joinWaitMs: 0 },
    );
    const served = await serveProcess(dir);
    stopServe = async () => void (await served.stop()); // once it has ended, its end again
    const address = /Serving at (\S+)/.exec(served.output())![1]!;
    const client = new Client({ name: 'test', version: '1' });
    const secret = readFileSync(token, 'utf8').trim();
    await client.connect(
      new StreamableHTTPClientTransport(new URL(address), {
        requestInit: { headers: { authorization: `Bearer ${secret}` } },
      }),
    );
    const run = await client.callTool({ name: 'run_view', arguments: { view_id: builtinViewId(mac.ctx, 'today') } });
    expect(run.structuredContent).toMatchObject({ view: { name: 'Today' } });
    const items = (run.structuredContent as { items: { task: { id: string } }[] }).items;
    expect(items.map((i) => i.task.id)).toContain(id); // the account's task, as Today lists it
    const bad = await client.callTool({ name: 'query', arguments: { filter: `Pick up the ${MARKER} & (` } });
    expect(bad.isError).toBe(true); // a failing call that carries the marker
    const task = await client.callTool({ name: 'get_task', arguments: { id } });
    expect(task.structuredContent).toMatchObject({ state: 'task', task: { title: `Pick up the ${MARKER}` } });
    await client.close();
    // [AGENT-28] the person's undo asks the running service through its socket; with none running, says so
    const undo = { kind: 'undo', token: 'claude', added: undefined, n: undefined, dryRun: false } as const;
    await runCommand(undo, { dir, ...options, terminal, joinWaitMs: 0 });
    expect(said.at(-1)).toBe('Nothing to undo.');
    expect(statSync(files.control).mode & 0o777).toBe(0o600);
    expect(await served.stop()).toBe(0); // stopped by SIGTERM, cleanly
    expect(existsSync(files.control)).toBe(false);
    await expect(runCommand(undo, { dir, ...options, terminal, joinWaitMs: 0 })).rejects.toThrow(NOT_RUNNING_TEXT);
    const kept = [
      served.output(),
      readFileSync(files.log, 'utf8'),
      ...readdirSync(files.audit).map((f) => readFileSync(join(files.audit, f), 'utf8')),
    ].join('\n');
    expect(kept).toContain('"tool":"get_task"');
    expect(kept.toLowerCase()).not.toContain(MARKER);
  });
});
