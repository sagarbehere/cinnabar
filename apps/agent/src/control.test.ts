// [AGENT-28] [AGENT-07] The control socket and `cinnabar-agent undo`: the person's undo of a token's steps, asked of the
// service listening on a test's folder, over a test account's runner.
import { seedNewAccount } from '@cinnabar/core';
import {
  createTestCore,
  fixedClock,
  readTask,
  renameStep,
  startedAgentRunner,
  TEST_STEPS,
} from '@cinnabar/core/testing';
import { NOT_RUNNING_TEXT, UNDO_PREVIEW_TEXT } from '@cinnabar/core/agent';
import { spawn } from 'node:child_process';
import { rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDirWithin } from '../../../scripts/lib/temp-dir';
import { runCommand, type CommandContext } from './commands';
import { askControl, CONTROL_PATH_MAX_BYTES, controlPathProblem, startControl, type ControlOptions } from './control';
import { installationFiles } from './installation';
import type { ServiceEvent } from './service';
import { readSettings, type AgentSettings, type SettingsFile, type TokenEntry } from './settings';
import { agentTokenOf } from './writes/write-tool';
import { tokenEntry } from './testing';

const NOW = '2026-12-08T09:00:00.000Z';

// the person's undo asks no preset: Look's
const entry = (name: string, created: string, removed: string | null = null): TokenEntry =>
  tokenEntry(name, { id: `id-${name}-${created}`, created, removed, ...(removed ? { hash: null } : {}) });
const hermes = entry('Hermes', '2026-12-08T08:00:00.000Z');

/** A folder short enough for its socket, removed with the test (an app's test makes its own: it can't reach tests/). */
function folder(): string {
  const dir = tempDirWithin('agent-control', CONTROL_PATH_MAX_BYTES - '/control.sock'.length);
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}

/** An account with a task Hermes renamed twice, A → B → C, and the control socket over its runner in a folder. */
async function setUp(tokens: TokenEntry[] = [hermes], o: { path?: string } = {}) {
  const t = createTestCore({ clock: fixedClock() });
  await seedNewAccount(t.ctx);
  const runner = await startedAgentRunner(t, { steps: TEST_STEPS });
  const id = await t.task({ title: 'A' });
  for (const title of ['B', 'C'])
    await runner.step(agentTokenOf({ ...hermes, preset: 'assistant' }), { tool: 'update_task' }, renameStep(id, title));
  const dir = folder();
  const events: ServiceEvent[] = [];
  const settings: AgentSettings = { ...(readSettings('{}') as SettingsFile).read, tokens };
  const options: ControlOptions = {
    path: o.path ?? installationFiles(dir).control,
    settings: () => settings,
    runner,
    record: (e) => void events.push(e),
    now: () => NOW,
  };
  const said: string[] = [];
  const x: CommandContext = {
    dir,
    uid: process.getuid!(),
    clock: fixedClock(),
    logger: { warn: () => {} },
    joinWaitMs: 0,
    links: null,
    keychain: null,
    restart: 'sudo systemctl restart cinnabar-agent',
    terminal: {
      out: (l) => void said.push(l),
      note: (l) => void said.push(l),
      secret: async () => '',
      confirm: async () => false,
      ask: async () => null,
    },
  };
  const undo = (more: { token?: string; n?: string; added?: string; dryRun?: boolean } = {}) =>
    runCommand(
      { kind: 'undo', token: more.token ?? 'hermes', added: more.added, n: more.n, dryRun: more.dryRun ?? false },
      x,
    );
  const title = async () => (await readTask(t, id)).title;
  return { t, dir, options, events, said, undo, title };
}

/** Starts the socket for the test, closed with it. */
async function listening(options: ControlOptions) {
  const control = await startControl(options);
  onTestFinished(() => control.close());
  return control;
}

/** A socket at `path` that a process listened on and was killed before it could remove it. */
async function staleSocket(path: string): Promise<void> {
  rmSync(path, { force: true });
  const child = spawn(process.execPath, [
    '-e',
    `require('node:net').createServer().listen(${JSON.stringify(path)}, () => console.log('listening'))`,
  ]);
  await new Promise((resolve) => child.stdout.once('data', resolve));
  child.kill('SIGKILL');
  await new Promise((resolve) => child.once('exit', resolve));
}

describe('[AGENT-28] cinnabar-agent undo, through the control socket', () => {
  it('[AGENT-28] [AGENT-07] takes back a token’s steps in the app’s words, any preset, audited as the person’s', async () => {
    const s = await setUp();
    await listening(s.options);
    expect(statSync(s.options.path).mode & 0o777).toBe(0o600);
    await s.undo({ dryRun: true, n: '5' });
    expect(s.said).toEqual([UNDO_PREVIEW_TEXT, '- Rename', '- Rename']); // each step by its label
    expect(await s.title()).toBe('C');
    s.said.length = 0;
    await s.undo();
    expect(await s.title()).toBe('B');
    expect(s.said).toEqual([expect.stringMatching(/undone\.$/)]);
    await s.undo({ n: '3' });
    expect(await s.title()).toBe('A');
    s.said.length = 0;
    await s.undo();
    expect(s.said).toEqual(['Nothing to undo.']);
    expect(s.events.filter((e) => e.kind === 'call')).toEqual([
      expect.objectContaining({ tool: 'undo', token: hermes, outcome: 'ok', by: 'person', ids: [] }),
      expect.objectContaining({ outcome: 'ok', by: 'person', ids: [expect.any(String)] }),
      expect.objectContaining({ outcome: 'ok', by: 'person' }),
      expect.objectContaining({ outcome: 'ok', by: 'person', ids: [] }),
    ]);
  });

  it('[AGENT-28] [AGENT-25] a removed token’s steps by its name; a name two tokens have had refused until --added picks one', async () => {
    const removed = { ...hermes, hash: null, removed: '2026-12-08T08:30:00.000Z' };
    const live = entry('Hermes', '2026-12-08T08:45:00.000Z');
    const s = await setUp([removed, live]);
    await listening(s.options);
    await expect(s.undo()).rejects.toThrow('More than one token has been called “hermes”');
    expect(await s.title()).toBe('C');
    await s.undo({ added: removed.created });
    expect(await s.title()).toBe('B');
    await expect(s.undo({ token: 'Ada' })).rejects.toThrow('No token is called “Ada”.');
    expect(s.events.filter((e) => e.kind === 'call')).toHaveLength(1); // a name the service can't place: not audited
  });

  it('[AGENT-28] refuses a bad n or no token before asking; with no service, or one that ended, says it isn’t running', async () => {
    const s = await setUp();
    await expect(s.undo({ n: '0' })).rejects.toThrow('n must be a whole number of 1 or more.');
    await expect(s.undo({ n: 'two' })).rejects.toThrow('n must be a whole number of 1 or more.');
    for (const n of ['0x2', '1e1', '2.0'])
      // digits only: not read as 2 or 10
      await expect(s.undo({ n })).rejects.toThrow('n must be a whole number of 1 or more.');
    await expect(s.undo({ token: ' ' })).rejects.toThrow('undo takes --token <name>');
    await expect(s.undo()).rejects.toThrow(NOT_RUNNING_TEXT); // no socket
    writeFileSync(s.options.path, ''); // a file left where the socket was: no one listens
    await expect(s.undo()).rejects.toThrow(NOT_RUNNING_TEXT);
    await staleSocket(s.options.path); // a socket left by a service killed: refused
    await expect(s.undo()).rejects.toThrow(NOT_RUNNING_TEXT);
    const control = await startControl(s.options); // a leftover is removed at start
    await control.close();
    await expect(s.undo()).rejects.toThrow(NOT_RUNNING_TEXT); // closed and removed at stop
    expect(await s.title()).toBe('C');
  });

  it('[AGENT-28] refuses a request it can’t read, and an n core refuses, audited as refused for its input', async () => {
    const s = await setUp();
    await listening(s.options);
    const raw = (text: string) =>
      new Promise<string>((resolve, reject) => {
        const socket = createConnection(s.options.path, () => socket.end(text));
        let answer = '';
        socket.on('data', (d) => (answer += String(d)));
        socket.on('end', () => resolve(answer));
        socket.on('error', reject);
      });
    expect(JSON.parse(await raw('not json'))).toEqual({ ok: false, problem: 'The service can’t read this request.' });
    expect(JSON.parse(await raw(JSON.stringify({ op: 'undo', token: 'hermes', extra: 1 })))).toMatchObject({
      ok: false,
    });
    expect(await askControl(s.options.path, { op: 'undo', token: 'hermes', n: 1.5 })).toEqual({
      ok: false,
      problem: 'n must be a whole number of 1 or more.',
    });
    expect(s.events).toEqual([expect.objectContaining({ outcome: 'refused:input', by: 'person' })]);
    expect(await s.title()).toBe('C');
  });

  it('[AGENT-28] a client that sends nothing doesn’t hold the stop; an answer that can’t be read is said in words', async () => {
    const s = await setUp();
    const control = await startControl(s.options);
    const silent = createConnection(s.options.path);
    await new Promise((resolve) => silent.once('connect', resolve));
    const started = performance.now();
    await control.close(); // with the silent client still connected: at once, not after the request's wait
    expect(performance.now() - started).toBeLessThan(1_000);
    silent.destroy();
    const sockets: Socket[] = [];
    const broken = createServer({ allowHalfOpen: true }, (socket) => void sockets.push(socket.end('not json')));
    await new Promise<void>((resolve) => broken.listen(s.options.path, resolve));
    onTestFinished(() => {
      for (const socket of sockets) socket.destroy();
      return new Promise<void>((resolve) => broken.close(() => resolve()));
    });
    expect(await askControl(s.options.path, { op: 'undo', token: 'hermes' })).toEqual({
      ok: false,
      problem: 'The service’s answer can’t be read: see the agent’s log, then check with --dry-run.',
    });
  });

  it('[AGENT-28] a socket path past what the system takes is refused in words, by the service and the command', async () => {
    const long = join(folder(), 'x'.repeat(CONTROL_PATH_MAX_BYTES), 'control.sock');
    const problem = controlPathProblem(long)!;
    expect(problem).toContain(`longer than the system allows (${CONTROL_PATH_MAX_BYTES} bytes)`);
    expect(controlPathProblem(join('/tmp', 'control.sock'))).toBeNull();
    const s = await setUp([hermes], { path: long });
    await expect(startControl(s.options)).rejects.toThrow(problem);
    expect(await askControl(long, { op: 'undo', token: 'hermes' })).toEqual({ ok: false, problem });
  });
});
