// [AGENT-47] connect's decisions, from facts, without touching the machine.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { parseArgs } from './args';
import {
  claudePath,
  clientPlan,
  codeCheck,
  codePaths,
  codeServer,
  connectedLines,
  desktopCheck,
  dryRunLines,
  failureLines,
  fileStem,
  filesOwner,
  headersScript,
  runnerRefusal,
  SECRET_PLACEHOLDER,
  settle,
  readStatus,
  statusWarnings,
  tokenAdd,
  tokenAddArgs,
  tokenRefusal,
  type Checked,
  type CodeFacts,
  type ConnectAsked,
  type DesktopFacts,
  type Runner,
  type Settled,
} from './connect';
import { shellWord, stepText, type InstallStep } from './install/steps';
import { helpLines } from './commands';
import { LINUX_SERVICE } from './install/linux';
import { macService } from './install/macos';

const HOME = '/Users/sam';
const SECRET = 'cin_secret-never-shown';
const ADDRESS = 'http://127.0.0.1:4791/mcp';
const DESKTOP = `${HOME}/Library/Application Support/Claude/claude_desktop_config.json`;

const runner = (o: Partial<Runner> = {}): Runner => ({
  platform: 'darwin',
  uid: 501,
  user: 'sam',
  home: HOME,
  dirGiven: false,
  installed: true,
  ...o,
});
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
const settled = (o: Partial<ConnectAsked> = {}): Settled => settle(asked(o), null) as Settled;
const codeFacts = (o: Partial<CodeFacts> = {}): CodeFacts => ({
  claude: '/Users/sam/.local/bin/claude',
  entry: false,
  filesOwner: null,
  ...o,
});
const desktopFacts = (config: DesktopFacts['config'] = { kind: 'missing' }): DesktopFacts => ({ folder: true, config });
const listed = (steps: readonly InstallStep[]) => steps.map((s) => stepText(s)).join('\n');

describe('[AGENT-47] who may connect, and with what', () => {
  it('[AGENT-47] runs as the person: refused as root (sudo on the Mac too), and on Linux as the agent’s user, first of all', () => {
    expect(runnerRefusal('claude-code', runner())).toBeNull();
    expect(runnerRefusal('claude-code', runner({ uid: 0 }))).toBe(
      'connect sets up your own assistant: run it as yourself, not as root.',
    );
    // given after another word, the wrapper ran it as the agent's user, through sudo, with its folder
    const asAgent = runner({ platform: 'linux', user: 'cinnabar-agent', uid: 998, dirGiven: true });
    expect(runnerRefusal('claude-code', asAgent)).toMatch(/never as the agent’s user: give connect as the first word/);
    // on the Mac the agent's user is no one's: the name alone means nothing there
    expect(runnerRefusal('claude-code', runner({ user: 'cinnabar-agent' }))).toBeNull();
  });

  it('[AGENT-47] on Linux: no Claude Desktop, no --dir, and the installed command needed; on the Mac Claude Desktop needs the link', () => {
    const linux = runner({ platform: 'linux', home: '/home/sam' });
    expect(runnerRefusal('claude-code', linux)).toBeNull();
    expect(runnerRefusal('claude-desktop', linux)).toMatch(/^There’s no Claude Desktop or Keychain on Linux/);
    expect(runnerRefusal('claude-code', { ...linux, dirGiven: true })).toMatch(
      /through \/usr\/local\/bin\/cinnabar-agent: it takes no --dir/,
    );
    expect(runnerRefusal('claude-code', { ...linux, installed: false })).toBe(
      'The agent isn’t installed here (there’s no /usr/local/bin/cinnabar-agent): install it first.',
    );
    expect(runnerRefusal('claude-desktop', runner({ installed: false }))).toBe(
      'The agent isn’t installed here (there’s no /Users/sam/.local/bin/cinnabar-agent): install it first.',
    );
    // the Mac's token is made in this process: a copy run from its download needs no link for Claude Code
    expect(runnerRefusal('claude-code', runner({ installed: false, dirGiven: true }))).toBeNull();
    // [AGENT-31] the help says which command doesn't take --dir: connect on Linux, as refused above, and no other
    expect(helpLines()[1]).toMatch(
      /each takes --dir <folder>.*, but connect on Linux, which reaches the installed service;/,
    );
  });

  it('[AGENT-47] the preset given or typed, none assumed; the README’s names unless --name; the ceiling as token add’s', () => {
    expect(settle(asked(), null)).toEqual({
      client: 'claude-code',
      name: 'claude-code',
      preset: 'assistant',
      ceiling: undefined,
      replace: false,
    });
    expect(settle(asked({ preset: undefined }), ' Capture ')).toMatchObject({ preset: 'capture' });
    expect(settle(asked({ preset: undefined }), null)).toEqual({
      problem: 'Give --preset <preset>: one of Look, Capture, Assistant, Organiser.',
    });
    expect(settle(asked({ preset: 'admin' }), null)).toEqual({
      problem: 'A preset is one of Look, Capture, Assistant, Organiser.',
    });
    expect(settle(asked({ client: 'claude-desktop' }), null)).toMatchObject({ name: 'Claude Desktop' });
    expect(settle(asked({ name: 'agent:x' }), null)).toHaveProperty('problem');
    expect(settle(asked({ ceiling: '0' }), null)).toEqual({
      problem: 'A ceiling is a whole number of tasks, 1 or more.',
    });
    expect(settle(asked({ ceiling: '40' }), null)).toMatchObject({ ceiling: '40' });
  });

  it('[AGENT-47] the installed agent’s status is read by its shape: anything else is refused in words, never a parse error', () => {
    const cmd = '/usr/local/bin/cinnabar-agent';
    expect(readStatus('{"joined":true,"running":false,"address":"http://127.0.0.1:4700/mcp"}\n', cmd)).toEqual({
      joined: true,
      running: false,
      address: 'http://127.0.0.1:4700/mcp',
    });
    for (const text of ['', 'Usage: cinnabar-agent …', '{"joined":"yes","running":false,"address":"x"}', '[]'])
      expect(() => readStatus(text, cmd), text).toThrow(
        `${cmd} status --json answered something that isn’t its status: update the agent, then run this again.`,
      );
  });

  it('[AGENT-47] not joined, or not running, is a warning, never a refusal, naming its system’s start', () => {
    const mac = { platform: 'darwin', uid: 501, home: '/Users/sam' } as const;
    const linux = { ...mac, platform: 'linux' } as const;
    expect(statusWarnings(mac, { joined: true, running: true, address: ADDRESS })).toEqual([]);
    expect(statusWarnings(linux, { joined: false, running: false, address: ADDRESS })).toEqual([
      `Warning: the installation hasn’t joined your account yet (cinnabar-agent join, then ${LINUX_SERVICE.start}): the assistant works once it has.`,
    ]);
    expect(statusWarnings(linux, { joined: true, running: false, address: ADDRESS })).toEqual([
      'Warning: the agent’s service isn’t running (sudo systemctl start cinnabar-agent): the assistant works once it runs.',
    ]);
    // launchd starts it once joined: the join alone; not running, its own start
    expect(statusWarnings(mac, { joined: false, running: false, address: ADDRESS })[0]).toContain(
      '(cinnabar-agent join):',
    );
    expect(statusWarnings(mac, { joined: true, running: false, address: ADDRESS })).toEqual([
      'Warning: the agent’s service isn’t running (launchctl kickstart gui/501/com.codemastery.cinnabar.agent): the assistant works once it runs.',
    ]);
    expect(macService(501, '/Users/sam').restart).toBe('launchctl kickstart -k gui/501/com.codemastery.cinnabar.agent');
    expect(LINUX_SERVICE.restart).toBe('sudo systemctl restart cinnabar-agent');
  });

  it('[AGENT-47] its token add, as the command line reads it back: the Keychain for Claude Desktop, standard output else', () => {
    for (const o of [{}, { ceiling: '40', replace: true }, { client: 'claude-desktop' as const, name: 'My desk' }]) {
      const c = tokenAdd(settled(o));
      expect(parseArgs(tokenAddArgs(c))).toEqual({ dir: undefined, command: c });
    }
    expect(tokenAddArgs(tokenAdd(settled({ replace: true })))).toEqual([
      'token',
      'add',
      'claude-code',
      '--preset',
      'assistant',
      '--replace',
      '--out',
      '-',
    ]);
    expect(tokenAdd(settled({ client: 'claude-desktop' }))).toMatchObject({ keychain: true, out: undefined });
  });

  it('[AGENT-47] a refusal of the token says nothing was written; a name taken says --replace', () => {
    expect(tokenRefusal('A token is already called “claude-code”.', true)).toBe(
      'A token is already called “claude-code”. Give --replace to replace it, or --name for another name. Nothing was written.',
    );
    expect(tokenRefusal('Another command is changing the settings: run this again.', false)).toBe(
      'Another command is changing the settings: run this again. Nothing was written.',
    );
  });
});

describe('[AGENT-47] Claude Code', () => {
  it('[AGENT-47] claude on the PATH first, else ~/.local/bin; a relative PATH entry is never asked', () => {
    const at =
      (...there: string[]) =>
      (file: string) =>
        there.includes(file);
    expect(
      claudePath('/usr/bin:/opt/claude/bin', HOME, at('/opt/claude/bin/claude', `${HOME}/.local/bin/claude`)),
    ).toBe('/opt/claude/bin/claude');
    expect(claudePath('/usr/bin', HOME, at(`${HOME}/.local/bin/claude`))).toBe(`${HOME}/.local/bin/claude`);
    expect(claudePath('bin:.', HOME, at('bin/claude', 'claude'))).toBeNull();
  });

  it('[AGENT-47] its files are named from the token’s: letters, digits, - and _ kept, anything else -', () => {
    expect(fileStem('claude-code')).toBe('claude-code');
    expect(fileStem('My bot.v2_x')).toBe('My-bot-v2_x');
    expect(fileStem('café/../x')).toBe('caf-----x');
    expect(codePaths(HOME, 'a.b')).toEqual({
      folder: `${HOME}/.config/cinnabar-agent`,
      token: `${HOME}/.config/cinnabar-agent/a-b.token`,
      script: `${HOME}/.config/cinnabar-agent/a-b-headers.sh`,
    });
  });

  it('[AGENT-47] a name whose files are another token’s is refused: two names, one file name, either way round', () => {
    const script = (name: string) => headersScript(name, codePaths(HOME, name).token);
    expect(filesOwner('a-b', script('a.b'), true)).toBe('a.b');
    expect(filesOwner('claude-code', null, true)).toBe('claude-code'); // the README's hand-made file
    expect(filesOwner('x', null, false)).toBeNull();
    const check = (name: string, owner: string | null) =>
      codeCheck(settled({ name }), codeFacts({ filesOwner: owner }), HOME);
    expect(check('a-b', 'a.b')).toEqual({
      problem: `${HOME}/.config/cinnabar-agent/a-b.token and its headers script are the token “a.b”’s: give another --name.`,
    });
    expect(check('a.b', 'a-b')).toHaveProperty('problem');
    expect(check('A.B', 'a.b')).not.toHaveProperty('problem'); // the same token: names compared as core compares them
    expect(check('a.b', null)).not.toHaveProperty('problem');
  });

  it('[AGENT-47] refused without its claude, or with a user-scope entry and no --replace', () => {
    expect(codeCheck(settled(), codeFacts({ claude: null }), HOME)).toEqual({
      problem: 'Claude Code isn’t here: there’s no claude on your PATH or in ~/.local/bin.',
    });
    expect(codeCheck(settled(), codeFacts({ entry: true }), HOME)).toEqual({
      problem: 'Claude Code has a cinnabar server for all your projects already: give --replace to replace it.',
    });
    expect(codeCheck(settled({ replace: true }), codeFacts({ entry: true }), HOME)).toMatchObject({ entry: true });
  });

  it('[AGENT-47] its plan: the folder, the secret, the script, add-json by claude’s full path; remove only when found', () => {
    const plan = (replace: boolean, entry: boolean) => {
      const s = settled({ replace });
      const c = codeCheck(s, codeFacts({ entry }), HOME) as Checked;
      return clientPlan(s, c, { home: HOME, secret: SECRET, address: ADDRESS });
    };
    const json = codeServer(ADDRESS, `${HOME}/.config/cinnabar-agent/claude-code-headers.sh`); // plain: no quotes needed
    expect(listed(plan(true, true)).split('\n')).toEqual([
      `folder: ${HOME}/.config/cinnabar-agent (0700)`,
      `write: ${HOME}/.config/cinnabar-agent/claude-code.token (0600)`,
      `write: ${HOME}/.config/cinnabar-agent/claude-code-headers.sh (0700)`,
      `run: ${HOME}/.local/bin/claude mcp remove cinnabar --scope user`,
      `run: ${HOME}/.local/bin/claude mcp add-json cinnabar --scope user ${shellWord(json)}`, // one word, as a shell reads it
    ]);
    // --replace on a client never set up: nothing to remove, and removing none would fail
    expect(listed(plan(true, false))).not.toContain('mcp remove');
    expect(listed(plan(false, false))).not.toContain('mcp remove');
    expect(plan(false, false)[1]).toMatchObject({ kind: 'write', text: `${SECRET}\n`, mode: 0o600 });
  });

  it('[AGENT-47] the helper is the script’s path quoted for the shell, which Claude Code runs it with: a home with a space', () => {
    const home = '/Users/Sam Smith';
    const s = settled();
    const plan = clientPlan(s, codeCheck(s, codeFacts(), home) as Checked, { home, secret: SECRET, address: ADDRESS });
    const run = plan.at(-1) as Extract<InstallStep, { kind: 'run' }>;
    const helper = (JSON.parse(run.argv.at(-1)!) as { headersHelper: string }).headersHelper;
    expect(helper).toBe("'/Users/Sam Smith/.config/cinnabar-agent/claude-code-headers.sh'");
    // as a shell reads it back: one word, the script's path
    const read = spawnSync('sh', ['-c', `printf %s ${helper}`], { encoding: 'utf8' });
    expect(read.stdout).toBe('/Users/Sam Smith/.config/cinnabar-agent/claude-code-headers.sh');
  });

  it('[AGENT-47] the server’s JSON has exactly the keys add-json keeps: an unknown one it drops silently', () => {
    expect(Object.keys(JSON.parse(codeServer(ADDRESS, '/h.sh')) as object)).toEqual(['type', 'url', 'headersHelper']);
    expect(JSON.parse(codeServer(ADDRESS, '/h.sh'))).toEqual({ type: 'http', url: ADDRESS, headersHelper: '/h.sh' });
  });

  it('[AGENT-47] the headers script prints the header from the token file’s path, quoted, a home with a space and a quote too', () => {
    const dir = tempDir("connect o'brien home");
    onTestFinished(() => dir[Symbol.dispose]());
    const token = join(dir.path, 'claude-code.token');
    writeFileSync(token, `${SECRET}\n`);
    const ran = spawnSync('sh', ['-c', headersScript('claude-code', token)], { encoding: 'utf8' });
    expect(JSON.parse(ran.stdout)).toEqual({ Authorization: `Bearer ${SECRET}` });
    expect(headersScript('claude-code', token)).not.toContain(SECRET);
  });
});

describe('[AGENT-47] Claude Desktop', () => {
  const file = (text: string, mode = 0o600): DesktopFacts['config'] => ({ kind: 'file', text, mode });
  const config = {
    mcpServers: { other: { command: '/bin/other', env: { KEY: 'k' } } },
    preferences: { theme: 'dark' },
    coworkUserFilesPath: '/Users/sam/Cowork',
  };

  it('[AGENT-47] refused without its folder, a link, not a file, not JSON whose mcpServers is an object', () => {
    const check = (f: DesktopFacts) => desktopCheck(settled({ client: 'claude-desktop' }), f, HOME);
    expect(check({ folder: false, config: { kind: 'missing' } })).toEqual({
      problem: `Claude Desktop isn’t installed, or hasn’t been opened yet: there’s no ${HOME}/Library/Application Support/Claude.`,
    });
    expect(check(desktopFacts({ kind: 'link' }))).toEqual({
      problem: `${DESKTOP} is a link: connect writes only a file of its own (the README shows the entry).`,
    });
    expect(check(desktopFacts({ kind: 'other' }))).toEqual({ problem: `${DESKTOP} isn’t a file.` });
    for (const text of ['{', '[]', '{"mcpServers": []}', '{"mcpServers": "x"}', 'null'])
      expect(check(desktopFacts(file(text)))).toEqual({
        problem: `${DESKTOP} isn’t JSON whose mcpServers is an object: fix it, then run this again.`,
      });
    // a missing file is an empty one; one without servers has none yet
    expect(check(desktopFacts())).toMatchObject({ was: null, mode: 0o600, json: {}, entry: false });
    expect(check(desktopFacts(file('{"preferences": {}}', 0o644)))).toMatchObject({ mode: 0o644, entry: false });
  });

  it('[AGENT-47] an entry there is refused without --replace; one that used another token is named', () => {
    const withEntry = (token: string) =>
      file(JSON.stringify({ mcpServers: { cinnabar: { command: '/x', args: ['bridge', '--token', token] } } }));
    expect(desktopCheck(settled({ client: 'claude-desktop' }), desktopFacts(withEntry('Old')), HOME)).toEqual({
      problem: `${DESKTOP} has a cinnabar server already: give --replace to replace it.`,
    });
    const replacing = settled({ client: 'claude-desktop', replace: true });
    expect(desktopCheck(replacing, desktopFacts(withEntry('Old')), HOME)).toMatchObject({ entry: true, other: 'Old' });
    expect(desktopCheck(replacing, desktopFacts(withEntry('claude desktop')), HOME)).toMatchObject({ other: null });
  });

  it('[AGENT-47] its plan: read again first, written whole with every other key kept, its mode kept, read back', () => {
    const s = settled({ client: 'claude-desktop' });
    const was = JSON.stringify(config);
    const c = desktopCheck(s, desktopFacts(file(was, 0o640)), HOME) as Checked;
    const plan = clientPlan(s, c, { home: HOME, secret: '', address: ADDRESS });
    expect(listed(plan).split('\n')).toEqual([
      `check: ${DESKTOP} is as read`,
      `write: ${DESKTOP} (0640)`,
      `check: ${DESKTOP} is as written`,
      'say: Quit and reopen Claude Desktop to use it.',
    ]);
    expect(plan[0]).toMatchObject({ kind: 'expect', text: was });
    const written = plan[1] as Extract<InstallStep, { kind: 'write' }>;
    expect(JSON.parse(written.text)).toEqual({
      ...config,
      mcpServers: {
        ...config.mcpServers,
        cinnabar: { command: `${HOME}/.local/bin/cinnabar-agent`, args: ['bridge', '--token', 'Claude Desktop'] },
      },
    });
    expect(plan[2]).toMatchObject({ kind: 'expect', text: written.text });
  });
});

describe('[AGENT-47] what it lists and says', () => {
  const s = settled();
  const c = codeCheck(s, codeFacts(), HOME) as Checked;

  it('[AGENT-47] a dry run lists the findings, the token’s step and the plan, never a secret, nor a write’s text', () => {
    const lines = dryRunLines(
      ['Warning: x'],
      'token: cinnabar-agent token add …',
      clientPlan(s, c, {
        home: HOME,
        secret: SECRET_PLACEHOLDER,
        address: ADDRESS,
      }),
    );
    expect(lines.slice(0, 3)).toEqual([
      'Warning: x',
      'It would do this, and has done nothing:',
      '  token: cinnabar-agent token add …',
    ]);
    expect(lines.join('\n')).not.toContain(SECRET_PLACEHOLDER);
    // the plan the real secret makes lists the same, nothing of it shown
    const real = dryRunLines(['Warning: x'], '', clientPlan(s, c, { home: HOME, secret: SECRET, address: ADDRESS }));
    expect(real.join('\n')).not.toContain(SECRET);
    expect(real.slice(3)).toEqual(lines.slice(3));
  });

  it('[AGENT-47] once done: the token, its preset and ceiling, what was written and how to undo it', () => {
    expect(connectedLines(s, c, { home: HOME, replaced: false })).toEqual([
      'Connected Claude Code to the Cinnabar agent with the token “claude-code” (Assistant, ceiling 100).',
      `Written: ${HOME}/.config/cinnabar-agent/claude-code.token (its secret, yours alone), ${HOME}/.config/cinnabar-agent/claude-code-headers.sh (the header Claude Code sends), and Claude Code’s cinnabar server for all your projects.`,
      `To undo it: ${HOME}/.local/bin/claude mcp remove cinnabar --scope user; rm ${HOME}/.config/cinnabar-agent/claude-code.token ${HOME}/.config/cinnabar-agent/claude-code-headers.sh; cinnabar-agent token remove claude-code`,
    ]);
    const replaced = settled({ replace: true });
    const checked = codeCheck(replaced, codeFacts({ entry: true }), HOME) as Checked;
    const lines = connectedLines(replaced, checked, { home: HOME, replaced: true });
    expect(lines[1]).toBe(
      'A token called “claude-code” before it is removed; this one has the default ceiling, 100, and is local (cinnabar-agent token set claude-code changes them).',
    );
    // --replace that found no token of the name says nothing was removed
    expect(connectedLines(replaced, checked, { home: HOME, replaced: false }).join('\n')).not.toContain('is removed');
    expect(lines[2]).toMatch(
      /^Its entry before may have used another token, which stays live: cinnabar-agent token list/,
    );
    const desk = settled({ client: 'claude-desktop', replace: true, ceiling: '20' });
    const entry = JSON.stringify({ mcpServers: { cinnabar: { args: ['bridge', '--token', 'Old desk'] } } });
    const d = desktopCheck(desk, desktopFacts({ kind: 'file', text: entry, mode: 0o600 }), HOME) as Checked;
    expect(connectedLines(desk, d, { home: HOME, replaced: true })).toEqual([
      'Connected Claude Desktop to the Cinnabar agent with the token “Claude Desktop” (Assistant, ceiling 20).',
      "A token called “Claude Desktop” before it is removed; this one has the ceiling 20 and is local (cinnabar-agent token set 'Claude Desktop' changes them).",
      "Its entry before used the token “Old desk”, which stays live: cinnabar-agent token remove 'Old desk' removes it.",
      `Written: the token’s secret in your Keychain, and the cinnabar server in ${DESKTOP}.`,
      `To undo it: take the cinnabar server out of ${DESKTOP}, then cinnabar-agent token remove 'Claude Desktop' (its Keychain secret goes with it).`,
    ]);
  });

  it('[AGENT-47] a failure in the client’s half: the token taken back, or kept with --replace, and what stays written', () => {
    const plan = clientPlan(s, c, { home: HOME, secret: SECRET, address: ADDRESS });
    const failure = 'run: claude mcp add-json … failed after 3 of 4 steps: exit 1';
    const back = failureLines(s, { failure, written: plan.slice(0, 3), tokenBack: true });
    expect(back).toEqual([
      failure,
      'The token “claude-code” was taken back, so none is left without a client.',
      `What it had written stays: folder: ${HOME}/.config/cinnabar-agent (0700); write: ${HOME}/.config/cinnabar-agent/claude-code.token (0600); write: ${HOME}/.config/cinnabar-agent/claude-code-headers.sh (0700).`,
    ]);
    expect(back.join('\n')).not.toContain(SECRET);
    expect(failureLines(s, { failure, written: [], tokenBack: { problem: 'locked' } })).toEqual([
      failure,
      'Taking the token back failed too (locked): cinnabar-agent token remove claude-code removes it.',
      'It had written nothing of the client’s.',
    ]);
    // the finish keeps every flag given: a ceiling dropped would reset it
    expect(failureLines(settled({ replace: true, ceiling: '40' }), { failure, written: [], tokenBack: null })[1]).toBe(
      'The token “claude-code” is kept, as the one of that name before it is gone already: finish with cinnabar-agent connect claude-code --name claude-code --preset assistant --ceiling 40 --replace.',
    );
  });
});
