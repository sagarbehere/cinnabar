// [AGENT-31] [AGENT-32] [AGENT-33] [AGENT-19] The command line's commands, each on a test's folder.
import { fixedClock, movableClock } from '@cinnabar/core/testing';
import { scaledTimeout } from '../../../scripts/lib/load-limits';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import type { Command } from './args';
import { AGENT_VERSION } from '@cinnabar/core/app-info';
import { AGENT_VERSION_TEXT } from './build';
import { NameTaken, runCommand, type CommandContext } from './commands';
import { installationFiles } from './installation';
import { LOCK_WAIT_MS, takeLock } from './lock';
import { readSettings, type SettingsFile } from './settings';
import { tokenOf } from './tokens';

function folder(): string {
  const dir = tempDir('agent-cli');
  onTestFinished(() => dir[Symbol.dispose]());
  return join(dir.path, 'agent');
}

/** Runs commands on `dir` as the person would, collecting what they say; `answers` for the questions asked. */
function cli(
  dir: string,
  o: {
    answers?: boolean[];
    clock?: CommandContext['clock'];
    keychain?: CommandContext['keychain'];
    links?: CommandContext['links'];
  } = {},
) {
  const said: string[] = [];
  const noted: string[] = [];
  const answers = [...(o.answers ?? [])];
  const asked: string[] = [];
  const x: CommandContext = {
    dir,
    uid: process.getuid!(),
    clock: o.clock ?? fixedClock(),
    logger: { warn: () => {} },
    joinWaitMs: 0,
    links: o.links ?? null,
    keychain: o.keychain ?? null,
    restart: 'sudo systemctl restart cinnabar-agent',
    terminal: {
      out: (line) => void said.push(line),
      note: (line) => void noted.push(line),
      secret: () => Promise.reject(new Error('no phrase in this test')),
      confirm: (question) => {
        asked.push(question);
        return Promise.resolve(answers.shift() ?? false);
      },
      ask: () => Promise.resolve(null),
    },
  };
  return {
    said,
    noted,
    asked,
    run: (c: Exclude<Command, { kind: 'serve' | 'bridge' | 'connect' }>) => runCommand(c, x),
  };
}

const settings = (dir: string): SettingsFile =>
  readSettings(readFileSync(installationFiles(dir).settings, 'utf8')) as SettingsFile;
const add = (name: string, more: Partial<Extract<Command, { kind: 'token-add' }>> = {}) =>
  ({
    kind: 'token-add',
    name,
    preset: 'look',
    ceiling: undefined,
    remote: false,
    out: undefined,
    keychain: false,
    replace: false,
    ...more,
  }) as const;

describe('[AGENT-31] tokens on the command line', () => {
  it('[AGENT-31] [AGENT-32] add: its secret shown once and kept only as its hash, in a file only its user reads', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    await run(add('claude', { preset: 'Assistant', ceiling: '40' }));
    const secret = said.at(-1)!;
    expect(said.slice(0, 2)).toEqual([
      'Added the token “claude” (Assistant).',
      'Its secret, shown only now: give it to the client as a Bearer token.',
    ]);
    expect(secret).toMatch(/^cin_[A-Za-z0-9_-]{43}$/);
    const text = readFileSync(installationFiles(dir).settings, 'utf8');
    expect(text).not.toContain(secret);
    expect(tokenOf(settings(dir).read, secret)).toMatchObject({ name: 'claude', preset: 'assistant', ceiling: 40 });
    expect(statSync(installationFiles(dir).settings).mode & 0o777).toBe(0o600);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });

  it('[AGENT-31] add --out: the secret in a file only its user reads, not on the screen', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    const out = join(dir, '..', 'claude.token');
    await run(add('claude', { out }));
    const secret = readFileSync(out, 'utf8').trim();
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(said.join('\n')).not.toContain(secret);
    expect(tokenOf(settings(dir).read, secret)?.name).toBe('claude');
  });

  it('[AGENT-31] add whose settings can’t be saved keeps no secret for it: the --out file goes again', async () => {
    const dir = folder();
    const { run } = cli(dir);
    await run({ kind: 'updates', on: true }); // the folder made
    const out = join(dir, '..', 'claude.token');
    chmodSync(dir, 0o500); // the settings can be read, not written
    onTestFinished(() => chmodSync(dir, 0o700));
    await expect(run(add('claude', { out }))).rejects.toThrow();
    expect(existsSync(out)).toBe(false);
  });

  it('[AGENT-31] add --out -: the secret alone on standard output, its words beside it on standard error', async () => {
    const dir = folder();
    const { said, noted, run } = cli(dir);
    await run(add('hermes', { out: '-' }));
    expect(said).toHaveLength(1);
    expect(tokenOf(settings(dir).read, said[0]!)?.name).toBe('hermes');
    expect(noted).toEqual([
      'Added the token “hermes” (Look).',
      'Its secret is on standard output, alone: keep it where only you can read it.',
    ]);
    expect(existsSync(join(dir, '-'))).toBe(false);
  });

  it('[AGENT-31] a preset is required and one of the four; a name a token has already is refused', async () => {
    const dir = folder();
    const { run } = cli(dir);
    await expect(run(add('claude', { preset: '' }))).rejects.toThrow(
      'A preset is one of Look, Capture, Assistant, Organiser.',
    );
    await run(add('claude'));
    // refused as a name taken, which the command line ends with its own exit code
    const taken = run(add(' CLAUDE '));
    await expect(taken).rejects.toBeInstanceOf(NameTaken);
    await expect(taken).rejects.toThrow('A token is already called “CLAUDE”.');
    expect(settings(dir).read.tokens).toHaveLength(1);
  });

  it('[AGENT-31] list, set and remove: never a secret; a removed token listed for a day; entries it can’t read named', async () => {
    const dir = folder();
    const clock = movableClock(`${FIXTURE_TODAY}T09:00:00.000Z`);
    const { said, run } = cli(dir, { clock });
    await run(add('claude'));
    await run(add('hermes'));
    await run({ kind: 'token-set', name: 'claude', preset: 'capture', ceiling: undefined, remote: true });
    await run({ kind: 'token-remove', name: 'hermes' });
    const file = installationFiles(dir).settings;
    const stored = JSON.parse(readFileSync(file, 'utf8')) as { tokens: unknown[] };
    writeFileSync(file, JSON.stringify({ ...stored, tokens: [...stored.tokens, { id: 'from-newer', name: 'x' }] }));
    said.length = 0;
    await run({ kind: 'token-list' });
    expect(said).toEqual([
      `claude: Capture, ceiling 100, remote, added ${FIXTURE_TODAY}T09:00:00.000Z`,
      `hermes: Look, ceiling 100, added ${FIXTURE_TODAY}T09:00:00.000Z, removed ${FIXTURE_TODAY}T09:00:00.000Z`,
      'An entry this version can’t read, which allows nothing: from-newer.',
    ]);
    clock.set(`${FIXTURE_TODAY.replace(/27$/, '29')}T09:00:00.000Z`); // two days on
    await run({ kind: 'token-set', name: 'claude', preset: undefined, ceiling: '5', remote: undefined });
    expect(settings(dir).read.tokens.map((t) => t.name)).toEqual(['claude']); // the removed one gone after a day
    expect(settings(dir).unreadable).toEqual(['from-newer']); // kept as found
    await expect(run({ kind: 'token-remove', name: 'nobody' })).rejects.toThrow('No token is called “nobody”.');
  });
});

describe('[AGENT-19] hosts and origins on the command line', () => {
  it('[AGENT-19] listed and unlisted, each checked before it is listed', async () => {
    const dir = folder();
    const { run } = cli(dir);
    await run({ kind: 'listed', list: 'hosts', value: 'Agent.Example.com', listed: true });
    await run({ kind: 'listed', list: 'origins', value: 'https://claude.ai', listed: true });
    expect(settings(dir).read).toMatchObject({ hosts: ['agent.example.com'], origins: ['https://claude.ai'] });
    await expect(run({ kind: 'listed', list: 'hosts', value: 'localhost:80', listed: true })).rejects.toThrow(
      'A host is a public name',
    );
    await run({ kind: 'listed', list: 'hosts', value: 'agent.example.com', listed: false });
    expect(settings(dir).read.hosts).toEqual([]);
  });
});

describe('[AGENT-33] status and forget', () => {
  it('[AGENT-33] status says what the installation holds; forget asks first, then removes everything', async () => {
    const dir = folder();
    const { said, asked, run } = cli(dir, { answers: [false, true] });
    await run(add('claude'));
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said[0]).toBe(AGENT_VERSION_TEXT); // first, in help's words: which agent this is
    expect(said).toContain('Account: not joined: cinnabar-agent join');
    expect(said).toContain('Service: not running');
    expect(said).toContain('Tokens: 1 (cinnabar-agent token list names them)');
    // [AGENT-33] a join that didn't finish says so, and how to finish it; one that did, joined
    writeFileSync(installationFiles(dir).phrase, 'a phrase\n');
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said).toContain(
      'Account: a join didn’t finish: cinnabar-agent join again with the same phrase (no service starts until then)',
    );
    writeFileSync(installationFiles(dir).joined, '');
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said).toContain('Account: joined');
    await run({ kind: 'forget', yes: false });
    expect(asked).toEqual([
      `Forget the installation in ${dir}: its replica, phrase, settings, tokens and logs? (y/N) `,
    ]);
    expect(said.at(-1)).toBe('Nothing was forgotten.');
    expect(existsSync(installationFiles(dir).settings)).toBe(true);
    await run({ kind: 'forget', yes: false });
    expect(said.at(-1)).toMatch(/^Forgot the installation: removed .*settings\.json/);
    expect(existsSync(installationFiles(dir).settings)).toBe(false);
  });
});

describe('[AGENT-31] status for a program', () => {
  it('[AGENT-31] status --json: one line of JSON, whether it has joined and its service runs, the settings’ address and the agent’s version', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    await run({ kind: 'port', value: '4800' });
    said.length = 0;
    await run({ kind: 'status', json: true });
    expect(said).toEqual([
      `{"joined":false,"running":false,"address":"http://127.0.0.1:4800/mcp","version":"${AGENT_VERSION}"}`,
    ]);
    writeFileSync(installationFiles(dir).phrase, 'a phrase\n'); // a join that finished
    writeFileSync(installationFiles(dir).joined, '');
    const release = takeLock(installationFiles(dir).lock); // a live service holds the lock
    onTestFinished(release);
    said.length = 0;
    await run({ kind: 'status', json: true });
    expect(JSON.parse(said[0]!)).toEqual({
      joined: true,
      running: true,
      address: 'http://127.0.0.1:4800/mcp',
      version: AGENT_VERSION,
    });
  });
});

describe('[AGENT-31] two commands changing the settings at once', () => {
  it(
    '[AGENT-31] the second is refused while the first holds the settings, to be run again; nothing lost',
    async () => {
      const dir = folder();
      const { run } = cli(dir);
      await run(add('first'));
      const release = takeLock(installationFiles(dir).settingsLock); // another command, between its read and its write
      onTestFinished(release);
      const others = [
        add('second'),
        { kind: 'token-set', name: 'first', preset: 'capture', ceiling: undefined, remote: undefined },
        { kind: 'token-remove', name: 'first' },
        { kind: 'listed', list: 'hosts', value: 'agent.example.com', listed: true },
        { kind: 'updates', on: false },
        { kind: 'port', value: '4800' },
      ] as const;
      for (const c of others)
        await expect(run(c), c.kind).rejects.toThrow(
          /^Another cinnabar-agent command is changing the settings: run this again/,
        );
      release();
      await run(add('second')); // once it has let go
      expect(settings(dir).read.tokens.map((t) => t.name)).toEqual(['first', 'second']);
    },
    scaledTimeout(10 * LOCK_WAIT_MS + 5_000),
  ); // each of six refusals waits for the lock first
});

describe('[AGENT-31] the port on the command line', () => {
  it('[AGENT-31] port set keeps the port in the settings, only it; the service not running listens there when it starts', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    await run({ kind: 'updates', on: true }); // the folder made, a setting beside the port
    await run({ kind: 'port', value: '4800' });
    expect(settings(dir).read).toMatchObject({ port: 4800, updates: true });
    expect(said.slice(-2)).toEqual([
      'The port is now 4800: the service listens there when it starts.',
      "Give clients the address http://127.0.0.1:4800/mcp (Claude Desktop's bridge reads it itself).",
    ]);
  });

  it('[AGENT-31] the service running: it says the restart that takes the new port, as this system runs it', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    await run({ kind: 'updates', on: true });
    const release = takeLock(installationFiles(dir).lock); // a live service holds the lock
    onTestFinished(release);
    writeFileSync(installationFiles(dir).listening, '4791\n'); // as the running service wrote it
    await run({ kind: 'port', value: '4800' });
    expect(said.at(-2)).toBe(
      'The port is now 4800. The service still listens on the old one until it restarts: sudo systemctl restart cinnabar-agent',
    );
    // status tells the two apart until the restart, and gives the one address once they agree
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said).toContain(
      'Address: http://127.0.0.1:4800/mcp once the service restarts; it answers on http://127.0.0.1:4791/mcp until then',
    );
    writeFileSync(installationFiles(dir).listening, '4800\n');
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said).toContain('Address: http://127.0.0.1:4800/mcp');
  });

  it('[AGENT-31] refuses what isn’t a port the service could open, the settings unchanged', async () => {
    const dir = folder();
    const { run } = cli(dir);
    await run({ kind: 'updates', on: true });
    for (const value of ['0', '80', '1023', '65536', 'abc', '4800.5', ' 4800', ''])
      await expect(run({ kind: 'port', value }), value).rejects.toThrow('A port is a whole number from 1024 to 65535');
    expect(settings(dir).read.port).toBe(4791);
  });
});

describe('[AGENT-49] the web app’s address on the command line', () => {
  it('[AGENT-49] web-app set keeps it in the settings and status shows it; web-app clear forgets it; one that isn’t an origin is refused', async () => {
    const dir = folder();
    const { said, run } = cli(dir);
    await run({ kind: 'updates', on: true }); // the folder made, a setting beside it
    await run({ kind: 'status', json: false });
    expect(said).toContain(
      'Web app: none (cinnabar-agent web-app set <address> names it, for get_task’s web addresses)',
    );
    await run({ kind: 'web-app', address: 'https://tasks.example.com' });
    expect(said.at(-1)).toBe(
      'The web app is at https://tasks.example.com: get_task gives a task’s address there too, https://tasks.example.com/task/<id>.',
    );
    expect(settings(dir).read).toMatchObject({ webApp: 'https://tasks.example.com', updates: true });
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(said).toContain('Web app: https://tasks.example.com');
    for (const address of ['tasks.example.com', 'https://tasks.example.com/', 'https://x.example/app'])
      await expect(run({ kind: 'web-app', address }), address).rejects.toThrow('An origin is a scheme and a host');
    await run({ kind: 'web-app', address: null });
    expect(said.at(-1)).toBe('The web app’s address is forgotten: get_task gives a task’s address in the apps alone.');
    expect(settings(dir).read.webApp).toBeNull();
  });
});

describe('[AGENT-46] the check for a newer agent, as the command line sees it', () => {
  const links = { source: 'https://github.com/someone/cinnabar', website: 'https://example.org', support: null };
  const updatesLine = (said: string[]) => said.find((l) => l.startsWith('Updates:') || l.startsWith('A newer agent'));

  it('[AGENT-46] updates off and on keep the switch in the settings, and status says it', async () => {
    const dir = folder();
    const { said, run } = cli(dir, { links });
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe('Updates: not checked yet: the service asks once a day');
    await run({ kind: 'updates', on: false });
    expect(said.at(-1)).toBe('The check for a newer agent is off: the service asks nothing.');
    expect(settings(dir).read.updates).toBe(false);
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe('Updates: off (cinnabar-agent updates on turns it on)');
    await run({ kind: 'updates', on: true });
    expect(said.at(-1)).toBe('The check for a newer agent is on: the service asks the project’s website once a day.');
    expect(settings(dir).read.updates).toBe(true);
  });

  it('[AGENT-46] status names a newer agent the service kept, and its page; none newer, as of when it asked', async () => {
    const dir = folder();
    const { said, run } = cli(dir, { links });
    await run({ kind: 'updates', on: true }); // the folder made
    const checked = '2026-12-09T10:00:00.000Z';
    const keep = (version: string) =>
      writeFileSync(installationFiles(dir).updates, JSON.stringify({ checked, latest: { version, read: checked } }));
    keep('99.0.0');
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe(
      'A newer agent is out: 99.0.0. Get it from https://github.com/someone/cinnabar/releases/tag/agent-v99.0.0, and update with its install.sh install.',
    );
    keep('0.0.1');
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe(`Updates: none newer, as of ${checked}`);
    // a check that failed since dates nothing it never got
    const later = '2026-12-12T10:00:00.000Z';
    writeFileSync(
      installationFiles(dir).updates,
      JSON.stringify({ checked: later, latest: { version: '0.0.1', read: checked } }),
    );
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe(`Updates: none newer, as of ${checked}; the last check, ${later}, got no answer`);
    writeFileSync(installationFiles(dir).updates, JSON.stringify({ checked: later, latest: null }));
    said.length = 0;
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe(`Updates: no answer yet: the last check, ${later}, got none`);
  });

  it('[AGENT-46] a build that names no website checks for none, and says so', async () => {
    const { said, run } = cli(folder());
    await run({ kind: 'status', json: false });
    expect(updatesLine(said)).toBe('Updates: none: this build names no project website to ask');
  });
});

/** A Keychain in memory, as `keychain.ts` keeps one installation's secrets by token id; `failing`, one whose writes fail. */
function memoryKeychain(o: { failing?: boolean } = {}) {
  const items = new Map<string, string>();
  const keychain: CommandContext['keychain'] = {
    store: (token, secret) => {
      if (o.failing) throw new Error('The Keychain couldn’t keep the token’s secret (security’s exit 45): locked.');
      items.set(token.id, secret);
    },
    read: (id) => items.get(id) ?? null,
    remove: (id) => void items.delete(id),
    removeAll: () => items.clear(),
  };
  return { items, keychain };
}

describe('[AGENT-31] [AGENT-44] a token’s secret in the Keychain', () => {
  it('[AGENT-31] [AGENT-44] token add --keychain keeps it there, never shown; token remove deletes it', async () => {
    const dir = folder();
    const { items, keychain } = memoryKeychain();
    const { said, noted, run } = cli(dir, { keychain });
    await run(add('Claude desktop', { keychain: true }));
    const [id, secret] = [...items][0]!;
    expect(tokenOf(settings(dir).read, secret)).toMatchObject({ id, name: 'Claude desktop' });
    expect(said).toEqual([
      'Added the token “Claude desktop” (Look).',
      "Its secret is in your Keychain, for Claude Desktop’s bridge: cinnabar-agent bridge --token 'Claude desktop'.",
    ]);
    expect([...said, ...noted].join('\n')).not.toContain(secret);
    await run({ kind: 'token-remove', name: ' claude DESKTOP ' }); // as the person types it: the item by its stored name
    expect(items.size).toBe(0);
  });

  it('[AGENT-31] [AGENT-44] token add --keychain whose settings can’t be saved leaves no secret in the Keychain', async () => {
    const dir = folder();
    const { items, keychain } = memoryKeychain();
    const { run } = cli(dir, { keychain });
    await run({ kind: 'updates', on: true }); // the folder made
    chmodSync(dir, 0o500); // the settings can be read, not written
    onTestFinished(() => chmodSync(dir, 0o700));
    await expect(run(add('Claude desktop', { keychain: true }))).rejects.toThrow();
    expect(items.size).toBe(0);
  });

  it('[AGENT-31] a secret the Keychain didn’t keep adds no token; where there is no Keychain, --keychain is refused', async () => {
    const dir = folder();
    const { run } = cli(dir, { keychain: memoryKeychain({ failing: true }).keychain });
    await expect(run(add('claude', { keychain: true }))).rejects.toThrow('The Keychain couldn’t keep');
    const linux = cli(folder());
    await expect(linux.run(add('claude', { keychain: true }))).rejects.toThrow(
      'There’s no Keychain here: the Keychain and the bridge are the Mac’s.',
    );
    expect(existsSync(installationFiles(dir).settings)).toBe(false);
  });

  it('[AGENT-31] token add --replace: the old token removed in the same change of the settings, its Keychain secret with it', async () => {
    const dir = folder();
    const { items, keychain } = memoryKeychain();
    const { said, run } = cli(dir, { keychain });
    await run(add('Claude desktop', { keychain: true, preset: 'Assistant', ceiling: '40', remote: true }));
    const [oldId, oldSecret] = [...items][0]!;
    said.length = 0;
    await run(add('claude DESKTOP', { keychain: true, replace: true }));
    const live = settings(dir).read.tokens.filter((t) => t.removed === null);
    expect(live).toEqual([
      expect.objectContaining({ name: 'claude DESKTOP', preset: 'look', ceiling: 100, remote: false }),
    ]);
    expect(settings(dir).read.tokens.find((t) => t.id === oldId)).toMatchObject({
      hash: null,
      removed: expect.any(String),
    });
    expect(tokenOf(settings(dir).read, oldSecret)).toBeNull();
    expect([...items.keys()]).toEqual([live[0]!.id]); // the old secret gone from the Keychain
    expect(said.slice(0, 2)).toEqual([
      'Added the token “claude DESKTOP” (Look).',
      "It replaces the token of that name (Assistant, ceiling 40, remote), refused from now on: the new one has only what this command gave it (cinnabar-agent token set 'Claude desktop' changes it).",
    ]);
    // with no token of the name, it adds one as without --replace
    await run(add('other', { replace: true }));
    expect(
      settings(dir)
        .read.tokens.filter((t) => t.removed === null)
        .map((t) => t.name),
    ).toEqual(['claude DESKTOP', 'other']);
  });

  it('[AGENT-31] token add --replace whose settings can’t be saved leaves the old token live, its secret kept', async () => {
    const dir = folder();
    const { items, keychain } = memoryKeychain();
    const { run } = cli(dir, { keychain });
    await run(add('desk', { keychain: true }));
    const [oldId, oldSecret] = [...items][0]!;
    chmodSync(dir, 0o500); // the settings can be read, not written
    onTestFinished(() => chmodSync(dir, 0o700));
    await expect(run(add('desk', { keychain: true, replace: true }))).rejects.toThrow();
    expect(tokenOf(settings(dir).read, oldSecret)).toMatchObject({ id: oldId });
    expect([...items]).toEqual([[oldId, oldSecret]]);
  });

  it('[AGENT-33] forget deletes the installation’s secrets with it; a forget declined keeps them', async () => {
    const dir = folder();
    const { items, keychain } = memoryKeychain();
    const { run } = cli(dir, { keychain, answers: [false, true] });
    await run(add('a', { keychain: true }));
    await run(add('b', { keychain: true }));
    await run({ kind: 'forget', yes: false });
    expect(items.size).toBe(2);
    await run({ kind: 'forget', yes: false });
    expect(items.size).toBe(0);
  });
});
