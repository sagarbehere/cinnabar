// [AGENT-31] [AGENT-32] [AGENT-33] [AGENT-19] [AGENT-28] [AGENT-44] What each command of the command line does to the
// installation's folder, but `serve` (`serve.ts`), `bridge` (`bridge.ts`) and `connect` (`connect.ts`), with the words it says; `undo` asks the running service (`control.ts`). The terminal is passed in, so each runs on a test's folder.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { instantMs, oneLineName, taskAddressPattern, type Clock } from '@cinnabar/core';
import { AGENT_VERSION_TEXT } from './build';
import {
  agentNameProblem,
  PRESET_NAMES,
  readPreset,
  typedCount,
  undoCountProblem,
  agentUpdateText,
} from '@cinnabar/core/agent';
import { AGENT_COMMAND, AGENT_VERSION, type ProjectLinks } from '@cinnabar/core/app-info';
import { agentCommand } from './command-text';
import { hostProblem } from './access';
import { COMMAND_USAGE, GLOBAL_FLAGS, type Command } from './args';
import { askControl } from './control';
import { prepareFolder, writePrivateFile } from './folder';
import {
  forgetInstallation,
  holdingSettings,
  writeSettings,
  type HeldSettings,
  installationFiles,
  joinAccount,
  loadSettings,
  joinState,
} from './installation';
import { LINUX_CLIENT_TEXT, NO_KEYCHAIN_TEXT, type Keychain } from './keychain';
import { lockProblem } from './lock';
import type { AgentLogger } from './replica';
import {
  isPort,
  mcpAddress,
  originProblem,
  portProblem,
  withListed,
  withPort,
  withTokenAdded,
  withTokenChanged,
  withUpdates,
  withWebApp,
  type SettingsFile,
  type TokenEntry,
} from './settings';
import { addToken, changeToken, liveToken, removeToken } from './tokens';
import { keptCheck, keptUpdate } from './update-check';

/** How a command talks to the person. */
export interface Terminal {
  out: (line: string) => void;
  /** [AGENT-31] A line for the person beside what a command writes for a program (standard error). */
  note: (line: string) => void;
  /** The recovery phrase: typed with the terminal's echo off, or, `fromStdin`, all of standard input. */
  secret: (prompt: string, fromStdin: boolean) => Promise<string>;
  /** A yes-or-no question; true for yes. */
  confirm: (question: string) => Promise<boolean>;
  /** [AGENT-47] A line typed in answer to `question`, or null when there is no terminal to ask at. */
  ask: (question: string) => Promise<string | null>;
}

/** What a command runs with. */
export interface CommandContext {
  dir: string;
  uid: number;
  clock: Clock;
  terminal: Terminal;
  logger: AgentLogger;
  /** How long `join` waits to catch up before it says the service will finish. */
  joinWaitMs: number;
  /** [AGENT-44] The installation's secrets in the Keychain: the Mac's; null where there is none. */
  keychain: Keychain | null;
  /** [AGENT-46] The project's links this build was made with (null run from the repository): where a newer agent is asked for. */
  links: ProjectLinks | null;
  /** [AGENT-31] The command that restarts the installed service on this system, for the words of `port set`. */
  restart: string;
}

/**
 * [AGENT-31] [AGENT-47] How `token add --replace`'s words start when it replaced a token: on standard error with
 * `--out -`, where `connect` on Linux reads it.
 */
export const REPLACED_NOTE = 'It replaces the token of that name';

/** [AGENT-31] `token add`'s exit code when a live token has the name and `--replace` isn't given: a script tells it apart. */
export const NAME_TAKEN_EXIT = 3;

/** [AGENT-31] `token add` refused: a live token has the name. */
export class NameTaken extends Error {}

/** [AGENT-31] `help`'s lines: the version, the folder each command takes, and every command's usage. */
export const helpLines = (): string[] => WORDS.help();

/** The command line's words, in one place. */
const WORDS = {
  help: () => [
    `${AGENT_COMMAND}: ${AGENT_VERSION_TEXT}`,
    `Commands (each takes ${GLOBAL_FLAGS.map((f) => `${f} <folder>`).join(', ')}, else CINNABAR_AGENT_DIR, else your data folder, but connect on Linux, which reaches the installed service; the installed command always uses the service's own):`,
    ...COMMAND_USAGE.map((usage) => `  ${usage}`),
  ],
  phrasePrompt: 'Recovery phrase, or the text of an Add a device code (not shown as you type): ',
  forgetQuestion: (dir: string) =>
    `Forget the installation in ${dir}: its replica, phrase, settings, tokens and logs? (y/N) `,
  notForgotten: 'Nothing was forgotten.',
  forgot: (names: readonly string[]) => `Forgot the installation: removed ${names.join(', ')}.`,
  tokenAdded: (name: string, preset: string) => `Added the token “${name}” (${preset}).`,
  tokenReplaced: (old: TokenEntry) =>
    `${REPLACED_NOTE} (${presetName(old.preset)}, ceiling ${old.ceiling}${old.remote ? ', remote' : ''}), refused from now on: the new one has only what this command gave it (${agentCommand`token set ${old.name}`} changes it).`,
  secretOnce: 'Its secret, shown only now: give it to the client as a Bearer token.',
  secretWritten: (path: string) => `Its secret is in ${path}, readable only by you.`,
  secretToOutput: 'Its secret is on standard output, alone: keep it where only you can read it.',
  secretInKeychain: (name: string) =>
    `Its secret is in your Keychain, for Claude Desktop’s bridge: ${agentCommand`bridge --token ${name}`}.`,
  tokenChanged: (name: string) => `Changed the token “${name}”.`,
  tokenRemoved: (name: string) => `Removed the token “${name}”: refused from now on.`,
  noTokens: `No tokens: add one with ${agentCommand`token add <name> --preset <preset>`}.`,
  unreadable: (ids: readonly string[]) =>
    `${ids.length === 1 ? 'An entry this version can’t read, which allows' : `${ids.length} entries this version can’t read, which allow`} nothing: ${ids.join(', ')}.`,
  undoNeedsToken: `undo takes --token <name>: the token whose steps to take back (${agentCommand`token list`} names them).`,
  port: (port: number, running: boolean, restart: string) => [
    running
      ? `The port is now ${port}. The service still listens on the old one until it restarts: ${restart}`
      : `The port is now ${port}: the service listens there when it starts.`,
    `Give clients the address ${mcpAddress(port)} (Claude Desktop's bridge reads it itself).`,
  ],
  webApp: (origin: string | null) =>
    origin === null
      ? 'The web app’s address is forgotten: get_task gives a task’s address in the apps alone.'
      : `The web app is at ${origin}: get_task gives a task’s address there too, ${taskAddressPattern(origin)}.`,
  webAppNone: `none (${agentCommand`web-app set <address>`} names it, for get_task’s web addresses)`,
  listed: (list: 'hosts' | 'origins', value: string, listed: boolean) =>
    `${listed ? 'Listed' : 'Unlisted'} the ${list === 'hosts' ? 'host' : 'origin'} ${value}.`,
  updates: (on: boolean) =>
    on
      ? 'The check for a newer agent is on: the service asks the project’s website once a day.'
      : 'The check for a newer agent is off: the service asks nothing.',
  updatesOff: `off (${agentCommand`updates on`} turns it on)`,
  updatesNone: 'none: this build names no project website to ask',
  updatesNever: 'not checked yet: the service asks once a day',
  updatesNoAnswer: (checked: string) => `no answer yet: the last check, ${checked}, got none`,
  updatesLatest: (read: string) => `none newer, as of ${read}`,
  updatesSince: (checked: string) => `; the last check, ${checked}, got no answer`,
};

/** [AGENT-46] What `status` says of the check for a newer agent. */
function updatesLine(path: string, on: boolean, links: ProjectLinks | null): string {
  if (!links?.website || !links.source) return `Updates: ${WORDS.updatesNone}`;
  if (!on) return `Updates: ${WORDS.updatesOff}`;
  const update = keptUpdate(path, links);
  if (update) return agentUpdateText(update);
  // dated by the answer it got, never by a check that failed since
  const { checked, latest } = keptCheck(path);
  if (checked === null) return `Updates: ${WORDS.updatesNever}`;
  if (latest === null) return `Updates: ${WORDS.updatesNoAnswer(checked)}`;
  return `Updates: ${WORDS.updatesLatest(latest.read)}${latest.read === checked ? '' : WORDS.updatesSince(checked)}`;
}

/** [AGENT-31] The settings file, a new installation's when there is none, or an error saying why it can't be read. */
function settingsOf(dir: string): SettingsFile {
  const file = loadSettings(dir);
  if ('problem' in file) throw new Error(file.problem);
  return file;
}

/** [AGENT-31] Writes `stored` whole, the settings' lock `held` (`writeSettings`), in the folder made as the person's. */
function saveSettings(held: HeldSettings, x: CommandContext, stored: Readonly<Record<string, unknown>>): void {
  prepareFolder(x.dir, x.uid);
  writeSettings(held, stored, instantMs(x.clock.now()));
}

/** [AGENT-31] `change` given the settings as read, the settings' lock held from that read to its write. */
function changingSettings<T>(x: CommandContext, change: (file: SettingsFile, held: HeldSettings) => T): T {
  prepareFolder(x.dir, x.uid); // the lock is a file in the folder
  return holdingSettings(x.dir, (held) => change(settingsOf(x.dir), held));
}

/** [AGENT-31] The live token of the name `token add --replace` replaces, or null; one there without it refused. */
function replacedBy(c: Extract<Command, { kind: 'token-add' }>, settings: SettingsFile['read']): TokenEntry | null {
  const live = liveToken(settings, c.name);
  if (live && !c.replace) throw new NameTaken(agentNameProblem(c.name, [live.name]) ?? '');
  return live ?? null;
}

/**
 * [AGENT-31] `token add` as read from `file`: its secret kept where asked (a file, the Keychain) before the token
 * exists, then the token saved; a save that fails removes the secret kept, so none is left that no token answers to.
 * With `replace`, a live token of the name is removed in that same save, and its Keychain secret once it is saved.
 */
function tokenAdded(
  c: Extract<Command, { kind: 'token-add' }>,
  x: CommandContext,
  file: SettingsFile,
  held: HeldSettings,
): { entry: TokenEntry; secret: string; replaced: TokenEntry | null } {
  const now = x.clock.now();
  const old = replacedBy(c, file.read);
  const others = old ? { ...file.read, tokens: file.read.tokens.filter((t) => t.id !== old.id) } : file.read;
  const added = orThrow(addToken(others, c, now));
  const removal = old ? orThrow(removeToken(file.read, old.name, now)) : null;
  const toFile = c.out !== undefined && c.out !== '-' ? c.out : null;
  if (toFile !== null) writePrivateFile(toFile, `${added.secret}\n`);
  if (c.keychain) keychainHere(x).store(added.entry, added.secret);
  try {
    const kept = removal ? withTokenChanged(file.stored, removal.id, removal.patch) : file.stored;
    saveSettings(held, x, withTokenAdded(kept, added.entry));
  } catch (error) {
    if (toFile !== null) rmSync(toFile, { force: true });
    if (c.keychain) keychainHere(x).remove(added.entry.id);
    throw error;
  }
  if (old) x.keychain?.remove(old.id); // [AGENT-31] its secret, if kept there, as token remove does
  return { ...added, replaced: old };
}

/** [AGENT-31] [AGENT-47] `token add` done: the new token, its secret, and the token it replaced, if any. */
export const addedToken = (c: Extract<Command, { kind: 'token-add' }>, x: CommandContext) =>
  changingSettings(x, (file, held) => tokenAdded(c, x, file, held));

/** [AGENT-44] The Keychain, or the error saying this system has none. */
function keychainHere(x: CommandContext): Keychain {
  if (!x.keychain) throw new Error(`${NO_KEYCHAIN_TEXT} ${LINUX_CLIENT_TEXT}`);
  return x.keychain;
}

/** A result's problem as the command's error, else its value. */
function orThrow<T extends object>(result: T | { problem: string }): T {
  if ('problem' in result) throw new Error(result.problem);
  return result;
}

/** A preset as the person names it, or says it can't be read (a newer version's, a hand edit). */
const presetName = (stored: unknown): string => {
  const preset = readPreset(stored);
  return preset ? PRESET_NAMES[preset] : 'a preset this version can’t read';
};

/** [AGENT-31] `token list`: each token, never its secret; removed ones as removed; entries it can't read, named. */
function tokenLines(file: SettingsFile): string[] {
  const lines = file.read.tokens.map((t) =>
    [
      `${t.name}: ${presetName(t.preset)}, ceiling ${t.ceiling}`,
      ...(t.remote ? ['remote'] : []),
      `added ${t.created}`,
      ...(t.removed ? [`removed ${t.removed}`] : []),
    ].join(', '),
  );
  if (!lines.length) lines.push(WORDS.noTokens);
  return file.unreadable.length ? [...lines, WORDS.unreadable(file.unreadable)] : lines;
}

/** [AGENT-33] What `status` says of the account, by `joinState`. */
const ACCOUNT_WORDS = {
  joined: 'joined',
  unfinished: `a join didn’t finish: ${agentCommand`join`} again with the same phrase (no service starts until then)`,
  'not joined': `not joined: ${agentCommand`join`}`,
} as const;

/** Whether the installation's service runs: a live one holds the lock. */
const serviceRuns = (dir: string): boolean => lockProblem(installationFiles(dir).lock) !== null;

/** [AGENT-31] The port a running service wrote it listens on, or null when it wrote none that can be read. */
function listeningPort(path: string): number | null {
  const n = existsSync(path) ? Number(readFileSync(path, 'utf8').trim()) : NaN;
  return isPort(n) ? n : null;
}

/** [AGENT-31] The address the settings give, and, while the service still answers on another, that one until it restarts. */
const addressLine = (port: number, listening: number | null): string =>
  listening === null || listening === port
    ? `Address: ${mcpAddress(port)}`
    : `Address: ${mcpAddress(port)} once the service restarts; it answers on ${mcpAddress(listening)} until then`;

/** [AGENT-31] `status --json`: whether the installation has joined and its service runs, its address and the agent's version, for a program. */
export function statusJson(dir: string): { joined: boolean; running: boolean; address: string; version: string } {
  const { port } = settingsOf(dir).read;
  return {
    joined: joinState(dir) === 'joined',
    running: serviceRuns(dir),
    address: mcpAddress(port),
    version: AGENT_VERSION,
  };
}

/** [AGENT-33] `status`: which agent this is (in `help`'s words), the installation as it stands, and whether its service runs. */
function statusLines(dir: string, links: ProjectLinks | null): string[] {
  const files = installationFiles(dir);
  const file = loadSettings(dir);
  const running = serviceRuns(dir);
  const lines = [
    AGENT_VERSION_TEXT,
    `Folder: ${dir}`,
    `Account: ${ACCOUNT_WORDS[joinState(dir)]}`,
    `Service: ${running ? 'running' : 'not running'}`,
  ];
  if ('problem' in file) return [...lines, `Settings: ${file.problem}`];
  const { name, relay, port, tokens, updates, webApp } = file.read;
  const live = tokens.filter((t) => t.removed === null).length;
  return [
    ...lines,
    `Name: ${name ?? 'none yet'}`,
    `Relay: ${relay ?? 'none yet'}`,
    addressLine(port, running ? listeningPort(files.listening) : null),
    `Control socket: ${files.control} (${agentCommand`undo`} asks the service there)`,
    `Tokens: ${live} (${agentCommand`token list`} names them)`,
    updatesLine(files.updates, updates, links),
    `Web app: ${webApp ?? WORDS.webAppNone}`,
  ];
}

/** A command of the given kind, but `serve`. */
type Of<K extends Command['kind']> = Extract<Command, { kind: K }>;
type Ran = Exclude<Command['kind'], 'serve' | 'bridge' | 'connect'>;

/** What each command does, saying its lines through `say`. */
const RUNS: { [K in Ran]: (c: Of<K>, x: CommandContext, say: (lines: readonly string[]) => void) => Promise<void> } = {
  help: async (_c, _x, say) => say(helpLines()),
  status: async (c, x, say) => say(c.json ? [JSON.stringify(statusJson(x.dir))] : statusLines(x.dir, x.links)),
  join: async (c, x, say) => {
    const phrase = await x.terminal.secret(WORDS.phrasePrompt, c.phraseFromStdin);
    const joined = await joinAccount(
      { dir: x.dir, phrase, relay: c.relay ?? '', name: c.name },
      { uid: x.uid, clock: x.clock, logger: x.logger, waitMs: x.joinWaitMs },
    );
    say(joined.lines);
  },
  forget: async (c, x, say) => {
    if (!c.yes && !(await x.terminal.confirm(WORDS.forgetQuestion(x.dir)))) return say([WORDS.notForgotten]);
    const removed = forgetInstallation(x.dir);
    x.keychain?.removeAll(); // [AGENT-33] its tokens' secrets, kept for the bridge
    say([WORDS.forgot(removed)]);
  },
  'token-add': async (c, x, say) => {
    const added = addedToken(c, x);
    const addedWords = [
      WORDS.tokenAdded(added.entry.name, presetName(added.entry.preset)),
      ...(added.replaced ? [WORDS.tokenReplaced(added.replaced)] : []),
    ];
    if (c.keychain) return say([...addedWords, WORDS.secretInKeychain(added.entry.name)]);
    if (c.out === '-') {
      [...addedWords, WORDS.secretToOutput].forEach((line) => x.terminal.note(line));
      return x.terminal.out(added.secret);
    }
    say(addedWords);
    say(c.out === undefined ? [WORDS.secretOnce, added.secret] : [WORDS.secretWritten(c.out)]);
  },
  'token-list': async (_c, x, say) => say(tokenLines(settingsOf(x.dir))),
  'token-set': async (c, x, say) => {
    changingSettings(x, (file, held) => {
      const edit = orThrow(changeToken(file.read, c.name, c));
      saveSettings(held, x, withTokenChanged(file.stored, edit.id, edit.patch));
    });
    say([WORDS.tokenChanged(oneLineName(c.name))]);
  },
  'token-remove': async (c, x, say) => {
    const edit = changingSettings(x, (file, held) => {
      const removed = orThrow(removeToken(file.read, c.name, x.clock.now()));
      saveSettings(held, x, withTokenChanged(file.stored, removed.id, removed.patch));
      return removed;
    });
    x.keychain?.remove(edit.id); // [AGENT-31] its secret, if kept there
    say([WORDS.tokenRemoved(oneLineName(c.name))]);
  },
  undo: async (c, x, say) => {
    if (!c.token.trim()) throw new Error(WORDS.undoNeedsToken);
    const n = c.n === undefined ? undefined : (typedCount(c.n) ?? NaN); // NaN: none, which core's rule refuses in words
    const nProblem = n === undefined ? null : undoCountProblem(n);
    if (nProblem) throw new Error(nProblem); // before asking: a typo needs no service
    const answer = await askControl(installationFiles(x.dir).control, {
      op: 'undo',
      token: c.token,
      ...(c.added === undefined ? {} : { added: c.added }),
      ...(n === undefined ? {} : { n }),
      ...(c.dryRun ? { dry_run: true } : {}),
    });
    if (!answer.ok) throw new Error(answer.problem);
    say(answer.lines);
  },
  updates: async (c, x, say) => {
    changingSettings(x, (file, held) => saveSettings(held, x, withUpdates(file.stored, c.on)));
    say([WORDS.updates(c.on)]);
  },
  port: async (c, x, say) => {
    const problem = portProblem(c.value);
    if (problem) throw new Error(problem);
    changingSettings(x, (file, held) => saveSettings(held, x, withPort(file.stored, Number(c.value))));
    say(WORDS.port(Number(c.value), serviceRuns(x.dir), x.restart));
  },
  'web-app': async (c, x, say) => {
    const problem = c.address === null ? null : originProblem(c.address);
    if (problem) throw new Error(problem);
    changingSettings(x, (file, held) => saveSettings(held, x, withWebApp(file.stored, c.address)));
    say([WORDS.webApp(c.address)]);
  },
  listed: async (c, x, say) => {
    const problem = c.list === 'hosts' ? hostProblem(c.value) : originProblem(c.value);
    if (problem && c.listed) throw new Error(problem);
    changingSettings(x, (file, held) => saveSettings(held, x, withListed(file.stored, c.list, c.value, c.listed)));
    say([WORDS.listed(c.list, c.value, c.listed)]);
  },
};

/** Runs one command but `serve`; an error's message is the person's words. */
export function runCommand(c: Of<Ran>, x: CommandContext): Promise<void> {
  // TypeScript can't tie a kind to its own handler's argument through the map: the map's type does
  const run = RUNS[c.kind] as (c: Of<Ran>, x: CommandContext, say: (lines: readonly string[]) => void) => Promise<void>;
  return run(c, x, (lines) => lines.forEach((l) => x.terminal.out(l)));
}
