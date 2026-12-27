/**
 * The social cut's assistant (docs/video.md, "The social cut"): a real agent (apps/agent, ADR 250) joined to the demo
 * account through the recording's own relay, an Assistant token for it, and Claude Code asked in print mode with that
 * agent as its only tool, so what the video shows is a real request, its real tool calls and a real change. Claude runs
 * in an empty folder, with no built-in tool and no MCP server but this agent's (`claudeArgs`): it can't touch the
 * repository, the machine or a real account (asked to "undo your last change" from the repository's folder, it once
 * reached for git).
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCommand } from '../../apps/agent/src/commands';
import { CONTROL_PATH_MAX_BYTES } from '../../apps/agent/src/control';
import { writePrivateFile } from '../../apps/agent/src/folder';
import { joinAccount } from '../../apps/agent/src/installation';
import { AGENT_TOOLS, DEFAULT_CEILING, PRESET_NAMES } from '../../packages/core/src/agent';
import { systemClock } from '../../packages/core/src/clock';
import { onFreePort, serveProcess } from '../../tests/sync/agent-process';
import { tempDir, tempDirWithin } from '../lib/temp-dir';

/** The model the video asks: as quick as the smaller one in a trial, and its answer is shown (the owner, 2026-12-27). */
const ASSISTANT_MODEL = 'sonnet';
/** The token's name: the agent signs each change with it ("updated by agent claude-code"). */
const TOKEN_NAME = 'claude-code';
/** Asked of every answer, so it fits the window on screen; not shown as part of the request. */
const SHORT_ANSWER = 'Answer in one short sentence of at most fifteen words, in plain text, without Markdown.';
/** The longest answer shown whole; a longer one is shown to the end of its first sentence. */
const ANSWER_MAX = 120;

/**
 * The arguments of `claude` for the clip's session: print mode, each message read from its input and each event written
 * as it happens (each tool call, then the answer), nothing kept on disk (`--no-session-persistence`: one process holds
 * the conversation); this agent's MCP server alone (`--strict-mcp-config`, and no Chrome, which is a built-in server
 * the user's settings may turn on), no built-in tool (`--tools ""`), only the agent's tools allowed, and anything else
 * refused rather than asked (`dontAsk`), whatever the user's own settings say.
 */
export function claudeArgs(o: { mcpConfig: string; model: string }): string[] {
  return [
    '-p',
    ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
    '--no-session-persistence',
    ...['--mcp-config', o.mcpConfig, '--strict-mcp-config', '--no-chrome'],
    ...['--tools', ''],
    ...['--allowedTools', 'mcp__cinnabar__*', '--permission-mode', 'dontAsk'],
    ...['--model', o.model],
    ...['--append-system-prompt', SHORT_ANSWER],
  ];
}

/** Claude's answer as the window shows it: its first paragraph, Markdown's emphasis taken out, its first sentence if long. */
export function answerText(answer: string): string {
  const first = (answer.trim().split(/\n\s*\n/)[0] ?? '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (first.length <= ANSWER_MAX) return first;
  return /^.+?[.!?](?=\s|$)/.exec(first)?.[0] ?? first;
}

/** What a line of Claude's stream says that the video shows: a tool it called (by name), or its answer. */
export type StreamEvent = { kind: 'tool'; name: string; input: unknown } | { kind: 'answer'; text: string };

/** Reads one line of `--output-format stream-json`; a failed run's result throws. */
export function streamEvents(line: string): StreamEvent[] {
  if (!line.trim()) return [];
  const event = JSON.parse(line) as {
    type?: string;
    is_error?: boolean;
    result?: unknown;
    message?: { content?: readonly { type?: string; name?: string; input?: unknown }[] };
  };
  if (event.type === 'assistant')
    return (event.message?.content ?? []).flatMap((c): StreamEvent[] =>
      c.type === 'tool_use' && c.name ? [{ kind: 'tool', name: c.name, input: c.input ?? {} }] : [],
    );
  if (event.type !== 'result') return [];
  if (event.is_error || typeof event.result !== 'string') throw new Error(`claude failed: ${line}`);
  return [{ kind: 'answer', text: event.result }];
}

/** How a request is sent (one conversation, in turn): told of each tool call as Claude makes it. */
interface AskOptions {
  onTool?: (name: string, input: unknown) => void;
}

/**
 * The agent's tools that write, of those Claude called (by Claude Code's name, `mcp__cinnabar__undo`): every tool but
 * the Look preset's, `undo` among them, by the agent's own definitions. A request is refused unless what it wrote with
 * is exactly the tool its caption describes (social-scenes.ts).
 */
export function writesOf(called: readonly string[]): string[] {
  return called
    .map((name) => /^mcp__cinnabar__(.+)$/.exec(name)?.[1] ?? name)
    .filter((name) => AGENT_TOOLS.find((t) => t.name === name)?.preset !== 'look');
}

/** Claude's answer to a request, and the tools it called for it, by name. */
interface Answer {
  text: string;
  tools: string[];
}

/** The assistant running: a request to it (resolves with its answer once Claude is done), and how to stop it all. */
export interface Assistant extends AsyncDisposable {
  ask: (prompt: string, o?: AskOptions) => Promise<Answer>;
  /** The limits its key was given: its preset's name and its hourly ceiling (the agent's default). */
  key: { preset: string; ceiling: number };
}

/** A message to Claude on its input, as `--input-format stream-json` reads one. */
export const userMessage = (text: string): string =>
  `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`;

/** One Claude session for the clip: requests asked in turn, one conversation, nothing kept on disk. */
export interface ClaudeSession {
  ask: (prompt: string, a: AskOptions) => Promise<Answer>;
  close: () => Promise<void>;
}

/** Starts Claude (`command`, `claude` but in a test) in the empty folder `cwd` with the MCP config `mcpConfig`, waiting for requests. */
export function claudeSession(where: { mcpConfig: string; cwd: string }, command = 'claude'): ClaudeSession {
  // not spawnSync: the screencast's frames arrive on this process's event loop while Claude works
  const child = spawn(command, claudeArgs({ mcpConfig: where.mcpConfig, model: ASSISTANT_MODEL }), {
    cwd: where.cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d: Buffer) => (err += d.toString()));
  /** The request waiting for its answer: what it is told, and how it ends. */
  let waiting: { a: AskOptions; tools: string[]; done: (r: Answer) => void; fail: (e: Error) => void } | null = null;
  /** Why the session can't answer any more (it ended, or said what nobody asked), once it can't: later requests fail with it. */
  let broken: Error | null = null;
  const fail = (e: Error) => {
    broken ??= e;
    waiting?.fail(e);
    waiting = null;
  };
  let pending = '';
  child.stdout.on('data', (d: Buffer) => {
    pending += d.toString();
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines)
      try {
        for (const e of streamEvents(line)) {
          if (!waiting) throw new Error(`claude said something nobody asked for: ${line}`);
          if (e.kind === 'tool') {
            waiting.tools.push(e.name);
            waiting.a.onTool?.(e.name, e.input);
          } else {
            waiting.done({ text: answerText(e.text), tools: waiting.tools });
            waiting = null;
          }
        }
      } catch (e) {
        fail(e instanceof Error ? e : new Error(String(e)));
      }
  });
  const closed = new Promise<void>((resolve) =>
    child.on('close', (code) => {
      fail(new Error(`claude ended ${code} before answering: ${err}`));
      resolve();
    }),
  );
  child.on('error', (e) => fail(e)); // claude not found, or not started
  child.stdin.on('error', (e) => fail(e)); // written to after it ended: otherwise lost
  return {
    ask: (prompt, a) =>
      new Promise<Answer>((done, reject) => {
        if (broken) return reject(broken);
        if (waiting) return reject(new Error('a request is still waiting for its answer'));
        waiting = { a, tools: [], done, fail: reject };
        child.stdin.write(userMessage(prompt));
      }),
    close: async () => {
      child.stdin.end();
      await closed;
    },
  };
}

/** How the agent's commands run here: as this user, on the real clock, quietly. */
const agentOptions = () => ({ uid: process.getuid?.() ?? 0, clock: systemClock, logger: { warn: () => {} } });

/** An Assistant token for Claude in the installation `dir`, its secret written to `out`. */
async function addToken(dir: string, out: string): Promise<void> {
  const quiet = {
    out: () => {},
    note: () => {},
    secret: async () => '',
    confirm: async () => false,
    ask: async () => null,
  };
  const command = {
    kind: 'token-add',
    name: TOKEN_NAME,
    preset: 'assistant',
    ceiling: undefined,
    remote: false,
    out,
    keychain: false,
    replace: false,
  } as const;
  await runCommand(command, {
    dir,
    ...agentOptions(),
    terminal: quiet,
    joinWaitMs: 0,
    keychain: null,
    links: null,
    restart: '',
  });
}

/** Claude's MCP config, in `dir`: the served agent alone, with the token's secret. */
function writeMcpConfig(dir: string, address: string, token: string): string {
  const mcpConfig = join(dir, 'mcp.json');
  const secret = readFileSync(token, 'utf8').trim();
  writePrivateFile(
    mcpConfig,
    JSON.stringify({
      mcpServers: { cinnabar: { type: 'http', url: address, headers: { Authorization: `Bearer ${secret}` } } },
    }),
  );
  return mcpConfig;
}

/** Joins an agent to the account of `phrase` through `relay`, serves it, and starts Claude to ask it. */
export async function startAssistant(o: { phrase: string; relay: string }): Promise<Assistant> {
  // the folders and the agent's service ended if starting fails partway; once it has started, they live as long as
  // the assistant
  await using stack = new AsyncDisposableStack();
  // its control socket's path has a hard limit
  const agentDir = stack.use(tempDirWithin('video-agent', CONTROL_PATH_MAX_BYTES - '/control.sock'.length));
  const empty = stack.use(tempDir('video-claude')); // Claude's working folder: nothing in it
  const dir = agentDir.path;
  await joinAccount(
    { dir, phrase: o.phrase, relay: o.relay, name: 'Mac agent' },
    { ...agentOptions(), waitMs: 30_000, isolated: true },
  );
  await onFreePort(dir);
  const token = join(dir, 'token');
  await addToken(dir, token);
  const served = await serveProcess(join('node_modules', '.bin', 'tsx'), [
    'apps/agent/src/cli.ts',
    'serve',
    '--dir',
    dir,
  ]);
  stack.defer(async () => void (await served.stop())); // before its folder goes: the stack ends in reverse
  const claude = claudeSession({ mcpConfig: writeMcpConfig(dir, served.address, token), cwd: empty.path });
  const started = stack.move();
  return {
    ask: (prompt, a = {}) => claude.ask(prompt, a),
    key: { preset: PRESET_NAMES.assistant, ceiling: DEFAULT_CEILING },
    [Symbol.asyncDispose]: async () => {
      await claude.close();
      await started.disposeAsync();
    },
  };
}
