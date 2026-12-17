// [AGENT-47] ADR 258: `connect` done. Its flow: who runs it, the preset, every check before anything is written, the
// token through the agent's half, then the client's half (`applyPlan`), a failure there taking the token back unless it
// replaced one. The facts it is decided from (`connect.ts`) and the agent's half are passed in, so a test gives its own;
// `connectHere` gathers this machine's.
import { AGENT_COMMAND, MCP_SERVER_NAME } from '@cinnabar/core/app-info';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { runCommand, statusJson, type CommandContext, type Terminal } from './commands';
import {
  claudePath,
  clientPlan,
  codeCheck,
  codePaths,
  connectedLines,
  desktopCheck,
  desktopPaths,
  dryRunLines,
  failureLines,
  fileStem,
  filesOwner,
  PRESET_QUESTION,
  runnerRefusal,
  SECRET_PLACEHOLDER,
  settle,
  statusWarnings,
  tokenAdd,
  tokenAddArgs,
  tokenRefusal,
  type AgentStatus,
  type CodeFacts,
  type ConnectAsked,
  type DesktopFacts,
  type DesktopFile,
  type Runner,
  type Settled,
  type TokenAdd,
} from './connect';
import { applyPlan, processMachine, StepFailed, type Machine } from './install/apply';
import { LINUX_PATHS } from './install/linux';
import { macPaths } from './install/macos';
import { shellWord } from './install/steps';

/** The agent's half: the installation's state, and its tokens, reached as this system does. */
export interface AgentHalf {
  /** How `--dry-run` lists the token's step. */
  tokenStep: (c: TokenAdd) => string;
  status: () => Promise<AgentStatus>;
  /** Adds the token: its secret, or null when it went to the Keychain; its refusal thrown. */
  addToken: (c: TokenAdd) => Promise<string | null>;
  removeToken: (name: string) => Promise<void>;
}

/** What `connect` runs with. */
export interface ConnectDeps {
  runner: Runner;
  terminal: Terminal;
  half: AgentHalf;
  /** Each client's facts, Claude Code's for the token `name`. */
  facts: { code: (name: string) => CodeFacts; desktop: () => DesktopFacts };
  machine: Machine;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** [AGENT-47] Runs `connect`; a refusal or failure is thrown in the person's words. */
export async function connect(asked: ConnectAsked, d: ConnectDeps): Promise<void> {
  const say = (line: string) => d.terminal.out(line);
  const refused = runnerRefusal(asked.client, d.runner);
  if (refused) throw new Error(refused);
  const s = settle(asked, asked.preset === undefined ? await d.terminal.ask(PRESET_QUESTION) : null);
  if ('problem' in s) throw new Error(s.problem);
  const status = await d.half.status();
  const { home } = d.runner;
  const checked =
    s.client === 'claude-code' ? codeCheck(s, d.facts.code(s.name), home) : desktopCheck(s, d.facts.desktop(), home);
  if ('problem' in checked) throw new Error(checked.problem);
  const warnings = statusWarnings(d.runner.platform, status);
  const token = tokenAdd(s);
  const planWith = (secret: string) => clientPlan(s, checked, { home, secret, address: status.address });
  if (asked.dryRun) return dryRunLines(warnings, d.half.tokenStep(token), planWith(SECRET_PLACEHOLDER)).forEach(say);
  warnings.forEach(say);
  const secret = await d.half.addToken(token).catch((error: unknown) => {
    throw new Error(tokenRefusal(s, messageOf(error)), { cause: error });
  });
  const plan = planWith(secret ?? '');
  try {
    applyPlan(plan, { dryRun: false, machine: d.machine, say });
  } catch (error) {
    if (!(error instanceof StepFailed)) throw error;
    const tokenBack = s.replace ? null : await takenBack(s, d.half);
    const lines = failureLines(s, { failure: error.message, written: plan.slice(0, error.done), tokenBack });
    throw new Error(lines.join('\n'), { cause: error });
  }
  connectedLines(s, checked, home).forEach(say);
}

/** The new token removed again after its client's half failed: true, or why it couldn't be. */
async function takenBack(s: Settled, half: AgentHalf): Promise<true | { problem: string }> {
  try {
    await half.removeToken(s.name);
    return true;
  } catch (error) {
    return { problem: messageOf(error) };
  }
}

/**
 * [AGENT-47] The Mac's agent half: the command's own, in this process, on the installation `context` makes, made only
 * when first used (a refusal before needs none).
 */
export function macHalf(context: () => CommandContext): AgentHalf {
  let made: CommandContext | undefined;
  const x = () => (made ??= context());
  const quiet = (out: (line: string) => void): CommandContext => ({
    ...x(),
    terminal: { ...x().terminal, out, note: () => {} }, // its words are connect's to say
  });
  return {
    tokenStep: (c) => `token: ${[AGENT_COMMAND, ...tokenAddArgs(c)].map(shellWord).join(' ')} (in this process)`,
    status: async () => statusJson(x().dir),
    addToken: async (c) => {
      const said: string[] = [];
      await runCommand(
        c,
        quiet((line) => void said.push(line)),
      );
      return c.keychain ? null : (said.at(-1) as string); // `--out -`: the secret alone, last
    },
    removeToken: (name) =>
      runCommand(
        { kind: 'token-remove', name },
        quiet(() => {}),
      ),
  };
}

/** [AGENT-47] One of the agent's commands through the installed command, as the agent's user: its standard output. */
function viaCommand(args: readonly string[]): string {
  // sudo asks for the password on the terminal itself; the secret comes back over the pipe
  const r = spawnSync(LINUX_PATHS.command, args, { stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr.trim().replace(`${AGENT_COMMAND}: `, ''));
  return r.stdout;
}

/** [AGENT-47] Linux's agent half: only through the installed command, never its folder. */
const linuxHalf: AgentHalf = {
  tokenStep: (c) =>
    `run: ${[LINUX_PATHS.command, ...tokenAddArgs(c)].map(shellWord).join(' ')} (as the agent’s user, through sudo, which may ask your password)`,
  status: async () => JSON.parse(viaCommand(['status', '--json'])) as AgentStatus,
  addToken: async (c) => viaCommand(tokenAddArgs(c)).trim(),
  removeToken: async (name) => void viaCommand(['token', 'remove', name]),
};

/** Whether `file` is a program this user may run. */
const runs = (file: string): boolean => {
  if (!existsSync(file)) return false;
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EACCES') return false;
    throw error;
  }
};

/** Whether Claude Code's user scope has a `cinnabar` server: asked from an empty folder, so no project's answers. */
function codeEntry(claude: string): boolean {
  // arch-exception(temp-dir-by-hand): the owner, scripts/lib/temp-dir.ts, is the repository's, which the agent's program may not import; this folder is removed as soon as the one command has run
  const empty = mkdtempSync(join(tmpdir(), `${AGENT_COMMAND}-connect-`));
  try {
    const r = spawnSync(claude, ['mcp', 'get', MCP_SERVER_NAME], { cwd: empty, stdio: 'ignore' });
    if (r.error) throw r.error;
    return r.status === 0;
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
}

/** [AGENT-47] Claude Code's facts on this machine. */
function codeFacts(home: string, name: string): CodeFacts {
  const claude = claudePath(process.env['PATH'] ?? '', home, runs);
  const p = codePaths(home, name);
  const script = existsSync(p.script) ? readFileSync(p.script, 'utf8') : null;
  return {
    claude,
    entry: claude !== null && codeEntry(claude),
    filesOwner: filesOwner(fileStem(name), script, existsSync(p.token)),
  };
}

/** [AGENT-47] Claude Desktop's facts on this machine: its folder, and its configuration as found, never through a link. */
export function desktopFacts(home: string): DesktopFacts {
  const p = desktopPaths(home);
  const found = lstatSync(p.config, { throwIfNoEntry: false });
  const config: DesktopFile = !found
    ? { kind: 'missing' }
    : found.isSymbolicLink()
      ? { kind: 'link' }
      : found.isFile()
        ? { kind: 'file', text: readFileSync(p.config, 'utf8'), mode: found.mode & 0o777 }
        : { kind: 'other' };
  return { folder: statSync(p.folder, { throwIfNoEntry: false })?.isDirectory() ?? false, config };
}

/** [AGENT-47] `connect` on this machine, as this process's user; `context` the Mac's installation, made only there. */
export function connectHere(
  asked: ConnectAsked,
  o: { uid: number; dirGiven: boolean; terminal: Terminal; context: () => CommandContext },
): Promise<void> {
  const platform = process.platform;
  if (platform !== 'darwin' && platform !== 'linux') throw new Error(`${AGENT_COMMAND} runs on Linux and macOS.`);
  const home = homedir();
  const runner: Runner = {
    platform,
    uid: o.uid,
    user: userInfo().username,
    sudoUser: process.env['SUDO_USER'],
    home,
    dirGiven: o.dirGiven,
    installed: existsSync(platform === 'linux' ? LINUX_PATHS.command : macPaths(home).command),
  };
  const facts = { code: (name: string) => codeFacts(home, name), desktop: () => desktopFacts(home) };
  const half = platform === 'linux' ? linuxHalf : macHalf(o.context);
  return connect(asked, { runner, terminal: o.terminal, half, facts, machine: processMachine });
}
