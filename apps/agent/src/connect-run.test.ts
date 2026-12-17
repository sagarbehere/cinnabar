// [AGENT-47] connect done on a test's home: its agent half, its client's facts and its machine given, nothing of the
// person's own touched.
import { fixedClock } from '@cinnabar/core/testing';
import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { codePaths, type AgentStatus, type CodeFacts, type ConnectAsked, type Runner, type TokenAdd } from './connect';
import { codeFacts, connect, desktopFacts, linuxHalf, macHalf, type AgentHalf } from './connect-run';
import { NameTaken, REPLACED_NOTE, type CommandContext, type Terminal } from './commands';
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

/**
 * An agent half that records each call; `refuse`, its token add's refusal (`taken`: of a name a live token has);
 * `replaced`, whether its token add replaced one; `onAdd`, what happens meanwhile.
 */
function half(
  o: { status?: Partial<AgentStatus>; refuse?: string; taken?: boolean; replaced?: boolean; onAdd?: () => void } = {},
) {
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
      if (o.refuse) throw o.taken ? new NameTaken(o.refuse) : new Error(o.refuse);
      added.push(c);
      o.onAdd?.();
      return { secret: c.keychain ? null : SECRET, replaced: o.replaced ?? false };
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
    const a = half({ refuse: 'A token is already called “claude-code”.', taken: true });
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

  it('[AGENT-47] when it replaced a token, the old one is gone already: the new one is kept and the words say how to finish', async () => {
    const { runner, facts, term } = setup({ code: { entry: true } });
    const a = half({ replaced: true });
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

  it('[AGENT-47] --replace that found no token of the name: a failure takes the new one back, and no words of one removed', async () => {
    const { runner, facts, term } = setup();
    const a = half({ replaced: false });
    const failing = connect(asked({ replace: true }), {
      runner,
      terminal: term.t,
      half: a.h,
      facts,
      machine: machine('add-json').m,
    });
    await expect(failing).rejects.toThrow('The token “claude-code” was taken back');
    expect(a.calls).toEqual(['status', 'add', 'remove claude-code']);
    // done, it says nothing of a token removed when none was
    const done = setup();
    await connect(asked({ replace: true }), {
      runner: done.runner,
      terminal: done.term.t,
      half: half({ replaced: false }).h,
      facts: done.facts,
      machine: machine().m,
    });
    expect(done.term.said.join('\n')).not.toContain('before it is removed');
    const swapped = setup();
    await connect(asked({ replace: true }), {
      runner: swapped.runner,
      terminal: swapped.term.t,
      half: half({ replaced: true }).h,
      facts: swapped.facts,
      machine: machine().m,
    });
    expect(swapped.term.said[1]).toMatch(/^A token called “claude-code” before it is removed/);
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
      expect.stringMatching(
        /^Warning: the agent’s service isn’t running \(launchctl kickstart gui\/\d+\/.*\): the assistant works once it runs\.$/,
      ),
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
    const first = await h.addToken(c);
    expect(first.replaced).toBe(false);
    const stored = () => readSettings(readFileSync(installationFiles(dir).settings, 'utf8')) as SettingsFile;
    expect(tokenOf(stored().read, first.secret!)).toMatchObject({ name: 'claude-code' });
    // the name taken: refused as such, which connect answers with --replace
    await expect(h.addToken(c)).rejects.toBeInstanceOf(NameTaken);
    const second = await h.addToken({ ...c, replace: true });
    expect(second.replaced).toBe(true);
    expect(tokenOf(stored().read, first.secret!)).toBeNull();
    await h.removeToken('claude-code');
    expect(tokenOf(stored().read, second.secret!)).toBeNull();
  });
});

/** An executable stand-in at `path`: a shell script. */
function standIn(path: string, script: string): string {
  writeFileSync(path, `#!/bin/sh\n${script}`, { mode: 0o755 });
  return path;
}

describe('[AGENT-47] Linux’s agent half, through the installed command (a stand-in here)', () => {
  /** A stand-in for /usr/local/bin/cinnabar-agent: it records its words, and answers as the agent's commands do. */
  function installed() {
    const dir = home();
    const log = join(dir, 'argv');
    const command = standIn(
      join(dir, 'cinnabar-agent'),
      `printf '%s\\n' "$@" > '${log}'
case "$1 $2 $3" in
  "status --json ") echo '{"joined":true,"running":false,"address":"http://127.0.0.1:4800/mcp"}' ;;
  "token add taken") echo 'cinnabar-agent: A token is already called “taken”.' >&2; exit 3 ;;
  "token add old") echo 'Added the token “old” (Look).' >&2; echo '${REPLACED_NOTE} (Look, ceiling 100), refused from now on.' >&2; echo 'cin_replacing' ;;
  "token add new") echo 'Added the token “new” (Look).' >&2; echo 'Its secret is on standard output.' >&2; echo ' cin_from-stdout ' ;;
  "token remove new") ;;
  *) echo 'cinnabar-agent: Another command is changing the settings: run this again.' >&2; exit 1 ;;
esac
`,
    );
    return { h: linuxHalf(command), argv: () => readFileSync(log, 'utf8').split('\n').slice(0, -1) };
  }
  const add = (name: string, replace = false): TokenAdd => ({
    kind: 'token-add',
    name,
    preset: 'look',
    ceiling: undefined,
    remote: false,
    out: '-',
    keychain: false,
    replace,
  });

  it('[AGENT-47] status --json read as JSON; the secret from standard output alone, its words from standard error', async () => {
    const { h, argv } = installed();
    expect(await h.status()).toEqual({ joined: true, running: false, address: 'http://127.0.0.1:4800/mcp' });
    expect(argv()).toEqual(['status', '--json']);
    expect(await h.addToken(add('new'))).toEqual({ secret: 'cin_from-stdout', replaced: false });
    expect(argv()).toEqual(['token', 'add', 'new', '--preset', 'look', '--out', '-']); // never a secret in its words
    expect(await h.addToken(add('old', true))).toEqual({ secret: 'cin_replacing', replaced: true });
    await h.removeToken('new');
    expect(argv()).toEqual(['token', 'remove', 'new']);
  });

  it('[AGENT-47] a refusal in its own words, without the command’s name; a name taken by its exit code', async () => {
    const { h } = installed();
    const taken = h.addToken(add('taken'));
    await expect(taken).rejects.toBeInstanceOf(NameTaken);
    await expect(taken).rejects.toThrow(/^A token is already called “taken”\.$/);
    const other = h.addToken(add('busy'));
    await expect(other).rejects.toThrow(/^Another command is changing the settings: run this again\.$/);
    await expect(other).rejects.not.toBeInstanceOf(NameTaken);
  });
});

describe('[AGENT-47] Claude Code’s facts, through its claude (a stand-in here)', () => {
  /** A stand-in claude on its own folder, answering `mcp get` with `code`; it records its words and its folder. */
  function claude(code: number) {
    const dir = home();
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    const log = join(dir, 'ran');
    standIn(join(bin, 'claude'), `{ pwd; ls -A; printf '%s\\n' "$@"; } > '${log}'\nexit ${code}\n`);
    return { dir, bin, ran: () => readFileSync(log, 'utf8').split('\n').slice(0, -1) };
  }

  it('[AGENT-47] its user-scope entry asked by mcp get from an empty folder of its own, removed after', () => {
    for (const [code, entry] of [
      [0, true],
      [1, false],
    ] as const) {
      const c = claude(code);
      expect(codeFacts(c.dir, 'claude-code', `/nowhere:${c.bin}`)).toEqual({
        claude: join(c.bin, 'claude'),
        entry,
        filesOwner: null,
      });
      const [folder, ...words] = c.ran();
      expect(words).toEqual(['mcp', 'get', 'cinnabar']); // nothing listed in the folder before them: it was empty
      expect(existsSync(folder!)).toBe(false);
    }
  });

  it('[AGENT-47] no claude on the PATH or in ~/.local/bin: none, and nothing asked', () => {
    expect(codeFacts(home(), 'claude-code', '/nowhere')).toEqual({ claude: null, entry: false, filesOwner: null });
  });
});
