// [AGENT-47] connect done on a test's home: its agent half, its client's facts and its machine given, nothing of the
// person's own touched.
import { fixedClock } from '@cinnabar/core/testing';
import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import type { CommandContext, Terminal } from './commands';
import { codePaths, type AgentStatus, type CodeFacts, type ConnectAsked, type Runner, type TokenAdd } from './connect';
import { connect, desktopFacts, macHalf, type AgentHalf } from './connect-run';
import { installationFiles } from './installation';
import { readSettings, type SettingsFile } from './settings';
import { tokenOf } from './tokens';

const SECRET = 'cin_the-new-secret';
const ADDRESS = 'http://127.0.0.1:4791/mcp';
const CLAUDE = '/opt/claude/bin/claude';

function home(): string {
  const dir = tempDir('connect-home');
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}

/** The person's terminal: what it says, and the line typed when asked (null: no terminal). */
function terminal(typed: string | null = null) {
  const said: string[] = [];
  const asked: string[] = [];
  const t: Terminal = {
    out: (line) => void said.push(line),
    note: (line) => void said.push(line),
    secret: () => Promise.reject(new Error('no secret here')),
    confirm: () => Promise.resolve(false),
    ask: (question) => {
      asked.push(question);
      return Promise.resolve(typed);
    },
  };
  return { said, asked, t };
}

/** An agent half that records each call; `refuse`, its token add's refusal; `onAdd`, what happens meanwhile. */
function half(o: { status?: Partial<AgentStatus>; refuse?: string; onAdd?: () => void } = {}) {
  const calls: string[] = [];
  const added: TokenAdd[] = [];
  const h: AgentHalf = {
    tokenStep: (c) => `token: add ${c.name}`,
    status: async () => {
      calls.push('status');
      return { joined: true, running: true, address: ADDRESS, ...o.status };
    },
    addToken: async (c) => {
      calls.push('add');
      if (o.refuse) throw new Error(o.refuse);
      added.push(c);
      o.onAdd?.();
      return c.keychain ? null : SECRET;
    },
    removeToken: async (name) => void calls.push(`remove ${name}`),
  };
  return { calls, added, h };
}

/** A machine that records what it ran, failing a command that includes `fails`. */
function machine(fails?: string) {
  const ran: string[] = [];
  return {
    ran,
    m: {
      run: (argv: readonly string[]) => {
        const line = argv.join(' ');
        if (fails && line.includes(fails)) throw new Error('Command failed: exit 1');
        ran.push(line);
      },
      succeeds: () => false,
      pause: () => {},
    },
  };
}

const asked = (o: Partial<ConnectAsked> = {}): ConnectAsked => ({
  kind: 'connect',
  client: 'claude-code',
  preset: 'assistant',
  name: undefined,
  ceiling: undefined,
  replace: false,
  dryRun: false,
  ...o,
});

function setup(o: { home?: string; code?: Partial<CodeFacts>; runner?: Partial<Runner>; typed?: string | null } = {}) {
  const at = o.home ?? home();
  const runner: Runner = {
    platform: 'darwin',
    uid: 501,
    user: 'sam',
    sudoUser: undefined,
    home: at,
    dirGiven: false,
    installed: true,
    ...o.runner,
  };
  const code: CodeFacts = { claude: CLAUDE, entry: false, filesOwner: null, ...o.code };
  const facts = { code: () => code, desktop: () => desktopFacts(at) };
  const term = terminal(o.typed ?? null);
  return { at, runner, facts, term };
}

const mode = (path: string) => statSync(path).mode & 0o777;

describe('[AGENT-47] connect claude-code', () => {
  it('[AGENT-47] makes the token, then its files and Claude Code’s entry, and says what it did', async () => {
    const { at, runner, facts, term } = setup();
    const a = half();
    const r = machine();
    await connect(asked(), { runner, terminal: term.t, half: a.h, facts, machine: r.m });
    expect(a.calls).toEqual(['status', 'add']);
    expect(a.added).toEqual([expect.objectContaining({ name: 'claude-code', preset: 'assistant', out: '-' })]);
    const p = codePaths(at, 'claude-code');
    expect(readFileSync(p.token, 'utf8')).toBe(`${SECRET}\n`);
    expect([mode(p.folder), mode(p.token), mode(p.script)]).toEqual([0o700, 0o600, 0o700]);
    expect(r.ran).toEqual([
      `${CLAUDE} mcp add-json cinnabar --scope user {"type":"http","url":"${ADDRESS}","headersHelper":"${p.script}"}`,
    ]);
    expect(term.said[0]).toBe(
      'Connected Claude Code to the Cinnabar agent with the token “claude-code” (Assistant, ceiling 100).',
    );
    expect(term.said.join('\n')).not.toContain(SECRET);
  });

  it('[AGENT-47] --replace on a client set up removes its entry first; on a fresh one, removes none', async () => {
    for (const entry of [true, false]) {
      const { runner, facts, term } = setup({ code: { entry } });
      const r = machine();
      await connect(asked({ replace: true }), { runner, terminal: term.t, half: half().h, facts, machine: r.m });
      expect(r.ran.map((l) => l.split(' ').slice(1, 3).join(' '))).toEqual(
        entry ? ['mcp remove', 'mcp add-json'] : ['mcp add-json'],
      );
    }
  });

  it('[AGENT-47] a client set up is refused without --replace, before the token: nothing written', async () => {
    const { at, runner, facts, term } = setup({ code: { entry: true } });
    const a = half();
    await expect(
      connect(asked(), { runner, terminal: term.t, half: a.h, facts, machine: machine().m }),
    ).rejects.toThrow('give --replace to replace it');
    expect(a.calls).toEqual(['status']);
    expect(existsSync(codePaths(at, 'claude-code').folder)).toBe(false);
  });

  it('[AGENT-47] the token’s own refusal is its check: nothing of the client’s is written', async () => {
    const { at, runner, facts, term } = setup();
    const a = half({ refuse: 'A token is already called “claude-code”.' });
    const r = machine();
    await expect(connect(asked(), { runner, terminal: term.t, half: a.h, facts, machine: r.m })).rejects.toThrow(
      'A token is already called “claude-code”. Give --replace to replace it, or --name for another name. Nothing was written.',
    );
    expect(existsSync(codePaths(at, 'claude-code').folder)).toBe(false);
    expect(r.ran).toEqual([]);
  });

  it('[AGENT-47] a failure in the client’s half takes the new token back, saying what stays written', async () => {
    const { runner, facts, term } = setup();
    const a = half();
    const failing = connect(asked(), { runner, terminal: term.t, half: a.h, facts, machine: machine('add-json').m });
    const error = await failing.then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(a.calls).toEqual(['status', 'add', 'remove claude-code']);
    const lines = error!.message.split('\n');
    expect(lines[0]).toMatch(/^run: .* mcp add-json .* failed after 3 of 4 steps: Command failed: exit 1$/);
    expect(lines[1]).toBe('The token “claude-code” was taken back, so none is left without a client.');
    expect(lines[2]).toMatch(
      /^What it had written stays: folder: .*; write: .*\.token \(0600\); write: .*-headers\.sh/,
    );
    expect(error!.message).not.toContain(SECRET);
  });

  it('[AGENT-47] with --replace the old token is gone already: the new one is kept and the words say how to finish', async () => {
    const { runner, facts, term } = setup({ code: { entry: true } });
    const a = half();
    const failing = connect(asked({ replace: true }), {
      runner,
      terminal: term.t,
      half: a.h,
      facts,
      machine: machine('add-json').m,
    });
    await expect(failing).rejects.toThrow(
      'The token “claude-code” is kept, as the one of that name before it is gone already: finish with cinnabar-agent connect claude-code --name claude-code --preset assistant --replace.',
    );
    expect(a.calls).toEqual(['status', 'add']);
  });

  it('[AGENT-47] a dry run asks the state and lists everything, adding no token and writing nothing', async () => {
    const { at, runner, facts, term } = setup({ typed: 'look' });
    const a = half({ status: { running: false } });
    const r = machine();
    await connect(asked({ preset: undefined, dryRun: true }), {
      runner,
      terminal: term.t,
      half: a.h,
      facts,
      machine: r.m,
    });
    expect(term.asked).toEqual(['Its token’s preset (Look, Capture, Assistant, Organiser): ']);
    expect(a.calls).toEqual(['status']);
    expect(term.said.slice(0, 3)).toEqual([
      'Warning: the agent’s service isn’t running: the assistant works once it runs.',
      'It would do this, and has done nothing:',
      '  token: add claude-code',
    ]);
    expect(term.said).toContain(`  write: ${codePaths(at, 'claude-code').token} (0600)`);
    expect(existsSync(codePaths(at, 'claude-code').folder)).toBe(false);
    expect(r.ran).toEqual([]);
  });

  it('[AGENT-47] no preset and nobody to ask: refused before asking the service anything', async () => {
    const { runner, facts, term } = setup({ typed: null });
    const a = half();
    await expect(
      connect(asked({ preset: undefined }), { runner, terminal: term.t, half: a.h, facts, machine: machine().m }),
    ).rejects.toThrow('Give --preset <preset>');
    expect(a.calls).toEqual([]);
  });

  it('[AGENT-47] run as the wrong user, refused before anything: no question, no service asked', async () => {
    const { runner, facts, term } = setup({ runner: { platform: 'linux', user: 'cinnabar-agent', dirGiven: true } });
    const a = half();
    await expect(
      connect(asked({ preset: undefined }), { runner, terminal: term.t, half: a.h, facts, machine: machine().m }),
    ).rejects.toThrow('give connect as the first word');
    expect([a.calls, term.asked]).toEqual([[], []]);
  });
});

describe('[AGENT-47] connect claude-desktop', () => {
  const desktop = (at: string) => {
    const folder = join(at, 'Library', 'Application Support', 'Claude');
    mkdirSync(folder, { recursive: true });
    return join(folder, 'claude_desktop_config.json');
  };
  const theirs = { mcpServers: { other: { command: '/bin/other', env: { KEY: 'k' } } }, preferences: { a: 1 } };

  it('[AGENT-47] adds the bridge beside every other server and key, its mode kept, and says to reopen it', async () => {
    const { at, runner, facts, term } = setup();
    const file = desktop(at);
    writeFileSync(file, JSON.stringify(theirs), { mode: 0o644 });
    const a = half();
    await connect(asked({ client: 'claude-desktop' }), {
      runner,
      terminal: term.t,
      half: a.h,
      facts,
      machine: machine().m,
    });
    expect(a.added).toEqual([expect.objectContaining({ name: 'Claude Desktop', keychain: true, out: undefined })]);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      ...theirs,
      mcpServers: {
        ...theirs.mcpServers,
        cinnabar: {
          command: join(at, '.local', 'bin', 'cinnabar-agent'),
          args: ['bridge', '--token', 'Claude Desktop'],
        },
      },
    });
    expect(mode(file)).toBe(0o644);
    expect(term.said).toContain('Quit and reopen Claude Desktop to use it.');
  });

  it('[AGENT-47] a new configuration is the person’s alone (0600)', async () => {
    const { at, runner, facts, term } = setup();
    const file = desktop(at);
    await connect(asked({ client: 'claude-desktop' }), {
      runner,
      terminal: term.t,
      half: half().h,
      facts,
      machine: machine().m,
    });
    expect(mode(file)).toBe(0o600);
  });

  it('[AGENT-47] one Claude Desktop changed since the check is left as it is, and the new token taken back', async () => {
    const { at, runner, facts, term } = setup();
    const file = desktop(at);
    writeFileSync(file, JSON.stringify(theirs));
    const meanwhile = JSON.stringify({ ...theirs, preferences: { a: 2 } });
    const a = half({ onAdd: () => writeFileSync(file, meanwhile) }); // as Claude Desktop writes it during a Keychain prompt
    await expect(
      connect(asked({ client: 'claude-desktop' }), {
        runner,
        terminal: term.t,
        half: a.h,
        facts,
        machine: machine().m,
      }),
    ).rejects.toThrow('another program changed it since it was read: nothing of it was written.');
    expect(readFileSync(file, 'utf8')).toBe(meanwhile);
    expect(a.calls).toEqual(['status', 'add', 'remove Claude Desktop']);
  });

  it('[AGENT-47] a configuration that is a link is refused, before the token', async () => {
    const { at, runner, facts, term } = setup();
    const file = desktop(at);
    const target = join(at, 'dotfiles.json');
    writeFileSync(target, '{}');
    symlinkSync(target, file);
    const a = half();
    await expect(
      connect(asked({ client: 'claude-desktop' }), {
        runner,
        terminal: term.t,
        half: a.h,
        facts,
        machine: machine().m,
      }),
    ).rejects.toThrow(`${file} is a link`);
    expect(a.calls).toEqual(['status']);
    expect(readFileSync(target, 'utf8')).toBe('{}');
  });
});

describe('[AGENT-47] the Mac’s agent half, in the command’s own process', () => {
  it('[AGENT-47] adds the token on the installation’s folder, giving back its secret; removes it', async () => {
    const dir = join(home(), 'agent');
    const x: CommandContext = {
      dir,
      uid: process.getuid!(),
      clock: fixedClock(),
      logger: { warn: () => {} },
      joinWaitMs: 0,
      links: null,
      keychain: null,
      restart: '',
      terminal: terminal().t,
    };
    const h = macHalf(() => x);
    expect(await h.status()).toEqual({ joined: false, running: false, address: ADDRESS });
    const c: TokenAdd = {
      kind: 'token-add',
      name: 'claude-code',
      preset: 'look',
      ceiling: undefined,
      remote: false,
      out: '-',
      keychain: false,
      replace: false,
    };
    const secret = (await h.addToken(c))!;
    const stored = () => readSettings(readFileSync(installationFiles(dir).settings, 'utf8')) as SettingsFile;
    expect(tokenOf(stored().read, secret)).toMatchObject({ name: 'claude-code' });
    await h.removeToken('claude-code');
    expect(tokenOf(stored().read, secret)).toBeNull();
  });
});
