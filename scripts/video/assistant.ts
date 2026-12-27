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
import { DEFAULT_CEILING, PRESET_NAMES } from '../../packages/core/src/agent';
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
 * The arguments of `claude` for one request: print mode, its events streamed as they happen (each tool call, then the
 * answer), this agent's MCP server alone (`--strict-mcp-config`), no built-in tool (`--tools ""`), only the agent's
 * tools allowed without asking; with `resume`, the conversation before it continued (`--continue`, in the same folder).
 */
export function claudeArgs(o: { prompt: string; mcpConfig: string; model: string; resume?: boolean }): string[] {
  return [
    '-p',
    o.prompt,
    ...(o.resume ? ['--continue'] : []),
    ...['--output-format', 'stream-json', '--verbose'],
    ...['--mcp-config', o.mcpConfig, '--strict-mcp-config'],
    ...['--tools', ''],
    ...['--allowedTools', 'mcp__cinnabar__*'],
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

/** How a request is sent: the conversation before it continued, and told of each tool call as Claude makes it. */
interface AskOptions {
  resume?: boolean;
  onTool?: (name: string, input: unknown) => void;
}

/** The assistant running: a request to it (resolves with its answer once Claude is done), and how to stop it all. */
export interface Assistant extends AsyncDisposable {
  ask: (prompt: string, o?: AskOptions) => Promise<string>;
  /** The limits its key was given: its preset's name and its hourly ceiling (the agent's default). */
  key: { preset: string; ceiling: number };
}

/** Claude asked `prompt` once, in the empty folder `cwd`, through the MCP config `mcpConfig`: resolves with its answer. */
function askClaude(prompt: string, a: AskOptions, where: { mcpConfig: string; cwd: string }): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    // not spawnSync: the screencast's frames arrive on this process's event loop while Claude works
    const args = claudeArgs({
      prompt,
      mcpConfig: where.mcpConfig,
      model: ASSISTANT_MODEL,
      ...(a.resume ? { resume: true } : {}),
    });
    const child = spawn('claude', args, { cwd: where.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let pending = '';
    let answer: string | null = null;
    let failed: Error | null = null;
    let err = '';
    child.stdout.on('data', (d: Buffer) => {
      pending += d.toString();
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (failed) return;
        try {
          for (const e of streamEvents(line))
            if (e.kind === 'tool') a.onTool?.(e.name, e.input);
            else answer = answerText(e.text);
        } catch (e) {
          failed = e instanceof Error ? e : new Error(String(e));
        }
      }
    });
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (failed) reject(failed);
      else if (code === 0 && answer !== null) resolve(answer);
      else reject(new Error(`claude ended ${code} without an answer: ${err}`));
    });
  });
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

/** Joins an agent to the account of `phrase` through `relay`, serves it, and readies Claude to ask it. */
export async function startAssistant(o: { phrase: string; relay: string }): Promise<Assistant> {
  // its control socket's path has a hard limit
  const agentDir = tempDirWithin('video-agent', CONTROL_PATH_MAX_BYTES - '/control.sock'.length);
  const empty = tempDir('video-claude'); // Claude's working folder: nothing in it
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
  const where = { mcpConfig: writeMcpConfig(dir, served.address, token), cwd: empty.path };
  return {
    ask: (prompt, a = {}) => askClaude(prompt, a, where),
    key: { preset: PRESET_NAMES.assistant, ceiling: DEFAULT_CEILING },
    [Symbol.asyncDispose]: async () => {
      await served.stop();
      agentDir[Symbol.dispose]();
      empty[Symbol.dispose]();
    },
  };
}
