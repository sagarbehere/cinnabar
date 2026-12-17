// [AGENT-47] ADR 258: an assistant connected in one command. The decisions, made from facts without touching the
// machine, as the install's plans are: who may run it, the checks and their refusals, the token's command, the client's
// half as a plan of the install's steps (`install/steps.ts`), the files' names, and the words. `connect-run.ts` gathers
// the facts and does it.
import { oneLineName, parsedJson } from '@cinnabar/core';
import { isRecord } from '@cinnabar/filter';
import { agentNameKey, agentNameProblem, DEFAULT_CEILING, PRESET_NAMES, typedCeiling } from '@cinnabar/core/agent';
import { AGENT_COMMAND, AGENT_SYSTEM_USER, APP_DISPLAY_NAME, MCP_SERVER_NAME } from '@cinnabar/core/app-info';
import { join } from 'node:path';
import type { Command, ConnectClient } from './args';
import { agentCommand } from './command-text';
import { LINUX_PATHS, LINUX_SERVICE } from './install/linux';
import { macPaths, macService } from './install/macos';
import { commandLine, planLines, shellWord, stepText, type InstallStep, type ServiceCommands } from './install/steps';
import { presetOf } from './tokens';

export type ConnectAsked = Extract<Command, { kind: 'connect' }>;
export type TokenAdd = Extract<Command, { kind: 'token-add' }>;

/** Each client as the person reads its name, and its token's name unless `--name` gives one (the README's). */
const CLIENTS: Readonly<Record<ConnectClient, { name: string; token: string }>> = {
  'claude-code': { name: 'Claude Code', token: 'claude-code' },
  'claude-desktop': { name: 'Claude Desktop', token: 'Claude Desktop' },
};

/** Who runs `connect`, and where. */
export interface Runner {
  platform: 'darwin' | 'linux';
  uid: number;
  /** The user's name. */
  user: string;
  home: string;
  /** Whether `--dir` was given. */
  dirGiven: boolean;
  /** Whether the installed command is there: Claude Desktop's on the Mac, the agent's half on Linux. */
  installed: boolean;
}

/** The words of a refusal, a warning, and what it did. */
const WORDS = {
  agentUser: `connect sets up your own assistant, so it runs as you, never as the agent’s user: give connect as the first word (${agentCommand`connect claude-code`}).`,
  root: 'connect sets up your own assistant: run it as yourself, not as root.',
  noDesktop: `There’s no Claude Desktop or Keychain on Linux: ${agentCommand`connect claude-code`}, or give a client the HTTP address (${agentCommand`status`} says it).`,
  noDir: `On Linux connect reaches the installed service through ${LINUX_PATHS.command}: it takes no --dir.`,
  notInstalled: (path: string) => `The agent isn’t installed here (there’s no ${path}): install it first.`,
  presetQuestion: `Its token’s preset (${Object.values(PRESET_NAMES).join(', ')}): `,
  presetNeeded: `Give --preset <preset>: one of ${Object.values(PRESET_NAMES).join(', ')}.`,
  notJoined: (service: ServiceCommands) =>
    `Warning: the installation hasn’t joined your account yet (${agentCommand`join`}${service.startsOnJoin ? '' : `, then ${service.start}`}): the assistant works once it has.`,
  notRunning: (service: ServiceCommands) =>
    `Warning: the agent’s service isn’t running (${service.start}): the assistant works once it runs.`,
  noClaude: 'Claude Code isn’t here: there’s no claude on your PATH or in ~/.local/bin.',
  filesTaken: (owner: string, token: string) =>
    `${token} and its headers script are the token “${owner}”’s: give another --name.`,
  codeEntry: `Claude Code has a ${MCP_SERVER_NAME} server for all your projects already: give --replace to replace it.`,
  noDesktopFolder: (folder: string) =>
    `Claude Desktop isn’t installed, or hasn’t been opened yet: there’s no ${folder}.`,
  desktopLink: (file: string) =>
    `${file} is a link: connect writes only a file of its own (the README shows the entry).`,
  desktopOther: (file: string) => `${file} isn’t a file.`,
  desktopNotJson: (file: string) => `${file} isn’t JSON whose mcpServers is an object: fix it, then run this again.`,
  desktopEntry: (file: string) => `${file} has a ${MCP_SERVER_NAME} server already: give --replace to replace it.`,
  reopen: 'Quit and reopen Claude Desktop to use it.',
  nameTaken: 'Give --replace to replace it, or --name for another name.',
  nothingWritten: 'Nothing was written.',
};

/**
 * [AGENT-47] Why this person, here, can't connect `client`; null when they can. Root and the agent's user are refused;
 * a person under `sudo -iu` is themselves, in their own home, and runs it.
 */
export function runnerRefusal(client: ConnectClient, r: Runner): string | null {
  const linux = r.platform === 'linux';
  if (linux && r.user === AGENT_SYSTEM_USER) return WORDS.agentUser; // `connect` not first: the wrapper switched users
  if (r.uid === 0) return WORDS.root;
  if (linux && client === 'claude-desktop') return WORDS.noDesktop;
  if (linux && r.dirGiven) return WORDS.noDir;
  if (r.installed || (!linux && client === 'claude-code')) return null; // the Mac's token is made in this process
  return WORDS.notInstalled(linux ? LINUX_PATHS.command : macPaths(r.home).command);
}

/** [AGENT-47] What to ask for the preset when none is given. */
export const PRESET_QUESTION = WORDS.presetQuestion;

/** What `connect` was asked, its preset and name settled and checked. */
export interface Settled {
  client: ConnectClient;
  name: string;
  /** As stored: `look`, `capture`, … */
  preset: string;
  ceiling: string | undefined;
  replace: boolean;
}

/** [AGENT-47] The preset (given, else typed at the terminal; null when nobody could be asked), name and ceiling, or why not. */
export function settle(asked: ConnectAsked, typedPreset: string | null): Settled | { problem: string } {
  const typed = asked.preset ?? typedPreset;
  if (typed === null) return { problem: WORDS.presetNeeded };
  const preset = presetOf(typed);
  if ('problem' in preset) return preset;
  const name = oneLineName(asked.name ?? CLIENTS[asked.client].token);
  const problem = agentNameProblem(name, []);
  if (problem) return { problem };
  const ceiling = asked.ceiling === undefined ? DEFAULT_CEILING : typedCeiling(asked.ceiling);
  if (typeof ceiling !== 'number') return ceiling;
  return { client: asked.client, name, preset: preset.preset, ceiling: asked.ceiling, replace: asked.replace };
}

/** The installation as `status --json` says it. */
export interface AgentStatus {
  joined: boolean;
  running: boolean;
  address: string;
}

/**
 * [AGENT-47] The installed agent's answer to `status --json` (Linux's half), read by its shape: one that isn't its status
 * (another version's, or none) is refused in words, never a raw parse error.
 */
export function readStatus(text: string, command: string): AgentStatus {
  const read = parsedJson(text)?.value;
  if (
    isRecord(read) &&
    typeof read['joined'] === 'boolean' &&
    typeof read['running'] === 'boolean' &&
    typeof read['address'] === 'string'
  )
    return { joined: read['joined'], running: read['running'], address: read['address'] };
  throw new Error(
    `${command} status --json answered something that isn’t its status: update the agent, then run this again.`,
  );
}

/** [AGENT-47] The installation's state as warnings, never refusals: the token and the client work once it runs. */
export function statusWarnings(r: Pick<Runner, 'platform' | 'uid' | 'home'>, s: AgentStatus): string[] {
  const service = r.platform === 'linux' ? LINUX_SERVICE : macService(r.uid, r.home);
  if (!s.joined) return [WORDS.notJoined(service)];
  return s.running ? [] : [WORDS.notRunning(service)];
}

/** [AGENT-47] `token add` as `connect` runs it: the secret in the Keychain for Claude Desktop, else on standard output. */
export const tokenAdd = (s: Settled): TokenAdd => ({
  kind: 'token-add',
  name: s.name,
  preset: s.preset,
  ceiling: s.ceiling,
  remote: false,
  out: s.client === 'claude-desktop' ? undefined : '-',
  keychain: s.client === 'claude-desktop',
  replace: s.replace,
});

/** [AGENT-47] `token add`'s words after the command's name, as the command line reads them back (`parseArgs`). */
export const tokenAddArgs = (c: TokenAdd): string[] => [
  ...['token', 'add', c.name, '--preset', c.preset],
  ...(c.ceiling === undefined ? [] : ['--ceiling', c.ceiling]),
  ...(c.replace ? ['--replace'] : []),
  ...(c.keychain ? ['--keychain'] : []),
  ...(c.out === undefined ? [] : ['--out', c.out]),
];

/** [AGENT-47] A token's name as a file's: letters, digits, `-` and `_` kept, anything else `-`. */
export const fileStem = (name: string): string => name.replace(/[^A-Za-z0-9_-]/g, '-');

/** [AGENT-47] Where Claude Code's token is kept for the token `name`: its secret, and the script printing its header. */
export function codePaths(home: string, name: string) {
  const folder = join(home, '.config', AGENT_COMMAND);
  const stem = fileStem(name);
  return { folder, token: join(folder, `${stem}.token`), script: join(folder, `${stem}-headers.sh`) };
}

/** The line of a headers script naming its token. */
const TOKEN_LINE = '# token: ';

/** [AGENT-47] The script Claude Code runs for its header (`headersHelper`): the secret read from its file each time. */
export const headersScript = (name: string, tokenFile: string): string => `#!/bin/sh
# The ${APP_DISPLAY_NAME} agent's header for Claude Code, written by ${agentCommand`connect claude-code`}.
${TOKEN_LINE}${name}
printf '{"Authorization": "Bearer %s"}' "$(cat ${shellWord(tokenFile)})"
`;

/**
 * [AGENT-47] Whose a token's files are: the token its headers script names, else, a token file alone (made by hand as
 * the README showed), the file's own name; null when there are none.
 */
export function filesOwner(stem: string, script: string | null, tokenFile: boolean): string | null {
  const named = script?.split('\n').find((line) => line.startsWith(TOKEN_LINE));
  if (named !== undefined) return named.slice(TOKEN_LINE.length);
  return script !== null || tokenFile ? stem : null;
}

/** [AGENT-47] `claude`: the first on the PATH, else `~/.local/bin/claude`, as `runs` says each path can be run; else null. */
export function claudePath(path: string, home: string, runs: (file: string) => boolean): string | null {
  const places = [...path.split(':').filter((dir) => dir.startsWith('/')), join(home, '.local', 'bin')];
  return places.map((dir) => join(dir, 'claude')).find(runs) ?? null;
}

/** What Claude Code's half is decided from. */
export interface CodeFacts {
  claude: string | null;
  /** Whether its user scope has a `cinnabar` server. */
  entry: boolean;
  /** Whose the token's files are (`filesOwner`). */
  filesOwner: string | null;
}

/** Claude Desktop's configuration as found. */
export type DesktopFile =
  { kind: 'missing' } | { kind: 'link' } | { kind: 'other' } | { kind: 'file'; text: string; mode: number };

/** What Claude Desktop's half is decided from. */
export interface DesktopFacts {
  folder: boolean;
  config: DesktopFile;
}

/** [AGENT-47] Claude Desktop's folder and configuration. */
export function desktopPaths(home: string) {
  const folder = join(home, 'Library', 'Application Support', 'Claude');
  return { folder, config: join(folder, 'claude_desktop_config.json') };
}

/** A check passed: what the client's half is made from. */
export type Checked =
  | { client: 'claude-code'; claude: string; entry: boolean }
  | {
      client: 'claude-desktop';
      /** The configuration as read (null: none), its mode, and its JSON. */
      was: string | null;
      mode: number;
      json: Record<string, unknown>;
      entry: boolean;
      /** The token its entry used, when another than this one. */
      other: string | null;
    };

/** [AGENT-47] Claude Code's check: its `claude`, the token's files, its entry; or why not. */
export function codeCheck(s: Settled, f: CodeFacts, home: string): Checked | { problem: string } {
  if (f.claude === null) return { problem: WORDS.noClaude };
  if (f.filesOwner !== null && agentNameKey(f.filesOwner) !== agentNameKey(s.name))
    return { problem: WORDS.filesTaken(f.filesOwner, codePaths(home, s.name).token) };
  if (f.entry && !s.replace) return { problem: WORDS.codeEntry };
  return { client: 'claude-code', claude: f.claude, entry: f.entry };
}

/** The token a Desktop entry runs the bridge with: `["bridge", "--token", <name>]`; null for another entry. */
const bridgeToken = (entry: unknown): string | null => {
  const args = isRecord(entry) && Array.isArray(entry['args']) ? (entry['args'] as unknown[]) : [];
  return args[0] === 'bridge' && args[1] === '--token' && typeof args[2] === 'string' ? args[2] : null;
};

/** Claude Desktop's configuration as JSON whose `mcpServers` is an object (a missing file an empty one), or null. */
function desktopJson(was: string | null): { json: Record<string, unknown>; servers: Record<string, unknown> } | null {
  const json = was === null ? {} : parsedJson(was)?.value;
  const servers = isRecord(json) ? (json['mcpServers'] ?? {}) : null;
  return isRecord(json) && isRecord(servers) ? { json, servers } : null;
}

/** [AGENT-47] Claude Desktop's check: its folder, its configuration a file of JSON, its entry; or why not. */
export function desktopCheck(s: Settled, f: DesktopFacts, home: string): Checked | { problem: string } {
  const p = desktopPaths(home);
  if (!f.folder) return { problem: WORDS.noDesktopFolder(p.folder) };
  if (f.config.kind === 'link') return { problem: WORDS.desktopLink(p.config) };
  if (f.config.kind === 'other') return { problem: WORDS.desktopOther(p.config) };
  const was = f.config.kind === 'file' ? f.config.text : null;
  const read = desktopJson(was);
  if (!read) return { problem: WORDS.desktopNotJson(p.config) };
  const { json, servers } = read;
  const entry = MCP_SERVER_NAME in servers;
  if (entry && !s.replace) return { problem: WORDS.desktopEntry(p.config) };
  const used = bridgeToken(servers[MCP_SERVER_NAME]);
  const other = used !== null && agentNameKey(used) !== agentNameKey(s.name) ? used : null;
  const mode = f.config.kind === 'file' ? f.config.mode : 0o600; // it may hold other servers' secrets
  return { client: 'claude-desktop', was, mode, json, entry, other };
}

/** [AGENT-47] Claude Code's server: exactly these keys, as `claude mcp add-json` drops one it doesn't know silently. */
export const codeServer = (address: string, script: string): string =>
  JSON.stringify({ type: 'http', url: address, headersHelper: script });

/** [AGENT-47] The secret's stand-in in a plan only listed. */
export const SECRET_PLACEHOLDER = '<the token’s secret>';

/** [AGENT-47] The client's half: its steps, given the token's secret and the service's address. */
export function clientPlan(
  s: Settled,
  c: Checked,
  o: { home: string; secret: string; address: string },
): InstallStep[] {
  if (c.client === 'claude-desktop') {
    const servers = { ...(c.json['mcpServers'] as Record<string, unknown> | undefined) };
    servers[MCP_SERVER_NAME] = { command: macPaths(o.home).command, args: ['bridge', '--token', s.name] };
    const text = `${JSON.stringify({ ...c.json, mcpServers: servers }, null, 2)}\n`;
    const { config } = desktopPaths(o.home);
    return [
      { kind: 'expect', path: config, text: c.was, as: 'read' }, // Claude Desktop writes it too
      { kind: 'write', path: config, text, mode: c.mode },
      { kind: 'expect', path: config, text, as: 'written' },
      { kind: 'say', text: WORDS.reopen },
    ];
  }
  const p = codePaths(o.home, s.name);
  const claude = (argv: string[]): InstallStep => ({ kind: 'run', argv });
  return [
    { kind: 'folder', path: p.folder, mode: 0o700 },
    { kind: 'write', path: p.token, text: `${o.secret}\n`, mode: 0o600 },
    { kind: 'write', path: p.script, text: headersScript(s.name, p.token), mode: 0o700 },
    // only when there is one: removing none fails
    ...(c.entry ? [claude(codeRemove(c.claude))] : []),
    // Claude Code runs the helper as a shell command: its path quoted, so a home with a space still sends the header
    claude([
      c.claude,
      'mcp',
      'add-json',
      MCP_SERVER_NAME,
      '--scope',
      'user',
      codeServer(o.address, shellWord(p.script)),
    ]),
  ];
}

/** [AGENT-47] Claude Code's command that removes its user-scope server: in the plan, and in the words that undo it. */
const codeRemove = (claude: string): string[] => [claude, 'mcp', 'remove', MCP_SERVER_NAME, '--scope', 'user'];

/** [AGENT-47] `--dry-run`'s listing: the checks' findings, the token's step, then the plan; never a write's text. */
export function dryRunLines(findings: readonly string[], tokenStep: string, plan: readonly InstallStep[]): string[] {
  return [...findings, ...planLines(plan, [tokenStep])];
}

/** [AGENT-47] What a refusal of the token's step says: its own words, `--replace` when the name was taken, nothing written. */
export const tokenRefusal = (refusal: string, nameTaken: boolean): string =>
  [refusal, ...(nameTaken ? [WORDS.nameTaken] : []), WORDS.nothingWritten].join(' ');

/** [AGENT-47] How the person undoes it, and what was written. */
function writtenAndUndo(s: Settled, c: Checked, home: string): string[] {
  const remove = agentCommand`token remove ${s.name}`;
  if (c.client === 'claude-desktop') {
    const { config } = desktopPaths(home);
    return [
      `Written: the token’s secret in your Keychain, and the ${MCP_SERVER_NAME} server in ${config}.`,
      `To undo it: take the ${MCP_SERVER_NAME} server out of ${config}, then ${remove} (its Keychain secret goes with it).`,
    ];
  }
  const p = codePaths(home, s.name);
  return [
    `Written: ${p.token} (its secret, yours alone), ${p.script} (the header Claude Code sends), and Claude Code’s ${MCP_SERVER_NAME} server for all your projects.`,
    `To undo it: ${commandLine(codeRemove(c.claude))}; ${commandLine(['rm', p.token, p.script])}; ${remove}`,
  ];
}

/**
 * [AGENT-47] What it says once done: the token, the one it replaced (only when there was one), a token another entry
 * used, what was written and how to undo it.
 */
export function connectedLines(s: Settled, c: Checked, o: { home: string; replaced: boolean }): string[] {
  const ceiling = s.ceiling ?? String(DEFAULT_CEILING);
  const preset = PRESET_NAMES[s.preset as keyof typeof PRESET_NAMES];
  return [
    `Connected ${CLIENTS[s.client].name} to the ${APP_DISPLAY_NAME} agent with the token “${s.name}” (${preset}, ceiling ${ceiling}).`,
    ...(o.replaced
      ? [
          `A token called “${s.name}” before it is removed; this one has ${s.ceiling === undefined ? `the default ceiling, ${ceiling},` : `the ceiling ${ceiling}`} and is local (${agentCommand`token set ${s.name}`} changes them).`,
        ]
      : []),
    ...(c.client === 'claude-desktop' && c.other !== null
      ? [
          `Its entry before used the token “${c.other}”, which stays live: ${agentCommand`token remove ${c.other}`} removes it.`,
        ]
      : []),
    ...(c.client === 'claude-code' && c.entry
      ? [
          `Its entry before may have used another token, which stays live: ${agentCommand`token list`} names them, ${agentCommand`token remove <name>`} removes one.`,
        ]
      : []),
    ...writtenAndUndo(s, c, o.home),
  ];
}

/** The command that finishes a connect whose client's half failed after its token replaced another: the same again. */
const finishCommand = (s: Settled): string =>
  s.ceiling === undefined
    ? agentCommand`connect ${s.client} --name ${s.name} --preset ${s.preset} --replace`
    : agentCommand`connect ${s.client} --name ${s.name} --preset ${s.preset} --ceiling ${s.ceiling} --replace`;

/**
 * [AGENT-47] What a failure in the client's half says: the step, the token taken back, or kept when it replaced one
 * (`tokenBack` null), and what stays written.
 */
export function failureLines(
  s: Settled,
  o: { failure: string; written: readonly InstallStep[]; tokenBack: true | { problem: string } | null },
): string[] {
  const back =
    o.tokenBack === null
      ? `The token “${s.name}” is kept, as the one of that name before it is gone already: finish with ${finishCommand(s)}.`
      : o.tokenBack === true
        ? `The token “${s.name}” was taken back, so none is left without a client.`
        : `Taking the token back failed too (${o.tokenBack.problem}): ${agentCommand`token remove ${s.name}`} removes it.`;
  const written = o.written.filter((step) => step.kind !== 'say' && step.kind !== 'expect');
  return [
    o.failure,
    back,
    written.length
      ? `What it had written stays: ${written.map((step) => stepText(step)).join('; ')}.`
      : 'It had written nothing of the client’s.',
  ];
}
