// [AGENT-28] [AGENT-07] ADR 250 decision 23: the service's control socket, through which `cinnabar-agent undo` asks the
// running service to take back a token's steps (one process holds the replica). A Unix socket in the installation's
// folder (`control.sock`, 0600 inside the 0700 folder: only the folder's user reaches it), one JSON request per
// connection, answered with one JSON line. The person's undo is core's (`runner.undoForPerson`), audited as theirs.
import {
  NEWER_STEP,
  NOTHING_TO_UNDO,
  NOT_RUNNING_TEXT,
  UNDO_PREVIEW_TEXT,
  UNREADABLE_STEP,
  type AgentRunner,
  type PersonUndoResult,
} from '@cinnabar/core/agent';
import { failureKind } from '@cinnabar/storage/failure-words';
import { chmodSync, rmSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { z } from 'zod';
import type { ServiceEvent } from './service';
import type { AgentSettings } from './settings';
import { tokenToUndo } from './tokens';
import { agentTokenOf } from './writes/write-tool';

/**
 * The longest socket path the systems take, in bytes: macOS keeps 104 with the ending zero (Linux 108), so one past it
 * would be cut short, or refused when the service starts.
 */
export const CONTROL_PATH_MAX_BYTES = 103;

/** The largest request taken: a name, a time and two small values. */
const MAX_REQUEST_BYTES = 16 * 1024;
/** How long a connection may take to send its request: the command sends it at once. */
const REQUEST_WAIT_MS = 5_000;

/** [AGENT-28] Why the control socket can't be at `path` (too long for the system), or null. */
export function controlPathProblem(path: string): string | null {
  return Buffer.byteLength(path, 'utf8') > CONTROL_PATH_MAX_BYTES
    ? `The control socket’s path, ${path}, is longer than the system allows (${CONTROL_PATH_MAX_BYTES} bytes): choose a folder with a shorter path (--dir).`
    : null;
}

/** [AGENT-28] The person's undo as the command line asks it. */
const UNDO_REQUEST = z.strictObject({
  op: z.literal('undo'),
  token: z.string().min(1),
  /** Which of several tokens that have had the name, by when it was added, as `token list` shows it. */
  added: z.string().optional(),
  n: z.number().optional(),
  dry_run: z.boolean().optional(),
});
type UndoRequest = z.infer<typeof UNDO_REQUEST>;

/** The service's answer: the lines to say, or why it did nothing. */
type ControlAnswer = { ok: true; lines: string[] } | { ok: false; problem: string };
const CONTROL_ANSWER = z.union([
  z.strictObject({ ok: z.literal(true), lines: z.array(z.string()) }),
  z.strictObject({ ok: z.literal(false), problem: z.string() }),
]);

/** [AGENT-28] The person's undo's result in words: a line per step it reached, or the steps a dry run would reach. */
function personUndoAnswer(r: PersonUndoResult): ControlAnswer {
  if (r.kind === 'refused') return { ok: false, problem: r.text };
  if (r.kind === 'undone') return { ok: true, lines: r.lines };
  if (!r.steps.length) return { ok: true, lines: [NOTHING_TO_UNDO] };
  const stepLine = (s: (typeof r.steps)[number]) =>
    s.kind === 'newer' ? NEWER_STEP : s.kind === 'unreadable' ? UNREADABLE_STEP : `- ${s.label ?? ''}`;
  return { ok: true, lines: [UNDO_PREVIEW_TEXT, ...r.steps.map(stepLine)] };
}

/** What the control socket answers with. */
export interface ControlOptions {
  path: string;
  /** The settings as the service reads them now; null while they can't be read. */
  settings: () => AgentSettings | null;
  runner: Pick<AgentRunner, 'undoForPerson'>;
  record: (event: ServiceEvent) => void;
  now: () => string;
}

/** [AGENT-28] [AGENT-07] One request's answer: the token its name means, its undo, the audit record as the person's. */
async function answerRequest(text: string, o: ControlOptions): Promise<ControlAnswer> {
  const parsed = UNDO_REQUEST.safeParse(parseJson(text));
  if (!parsed.success) return { ok: false, problem: 'The service can’t read this request.' };
  const asked = parsed.data;
  const settings = o.settings();
  if (settings === null) return { ok: false, problem: 'The settings can’t be read: see the agent’s log.' };
  const token = tokenToUndo(settings, asked.token, { added: asked.added, now: o.now() });
  if ('problem' in token) return { ok: false, problem: token.problem };
  const record = (outcome: Extract<ServiceEvent, { kind: 'call' }>['outcome'], ids: string[] = []) =>
    o.record({ kind: 'call', token, tool: 'undo', outcome, ids, by: 'person' });
  let result: PersonUndoResult;
  try {
    result = await o.runner.undoForPerson(agentTokenOf(token), {
      ...(asked.n === undefined ? {} : { n: asked.n }),
      ...(asked.dry_run === undefined ? {} : { dryRun: asked.dry_run }),
    });
  } catch (error) {
    record('error');
    o.record({ kind: 'failed', error: failureKind(error) });
    return { ok: false, problem: `The agent couldn’t undo (${failureKind(error)}): see its log.` };
  }
  if (result.kind === 'refused') record(`refused:${result.reason}`);
  else record('ok', result.kind === 'undone' ? [...result.changed.tasks, ...result.changed.views] : []);
  return personUndoAnswer(result);
}

/** The JSON `text` holds, or null when it isn't JSON (a request the service can't read, or an answer the command can't). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null; // not JSON: answered as a request it can't read
  }
}

/** A socket's whole text, until its writer ends it; null past `max` bytes. */
function readAll(socket: Socket, max: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) return resolve(null);
      chunks.push(chunk);
    });
    socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    socket.on('error', reject);
  });
}

/**
 * [AGENT-28] Listens on the control socket at `o.path`: a leftover one (a service that ended without closing it) is
 * removed first, as the caller holds the installation's lock. Resolves once it listens; `close` stops it and removes it.
 */
export async function startControl(o: ControlOptions): Promise<{ close: () => Promise<void> }> {
  const problem = controlPathProblem(o.path);
  if (problem) throw new Error(problem);
  rmSync(o.path, { force: true });
  const open = new Set<Socket>();
  // half open: a request ends the client's side, and the answer still goes back on the socket
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    socket.setTimeout(REQUEST_WAIT_MS, () => socket.destroy()); // a client that never sends holds nothing
    readAll(socket, MAX_REQUEST_BYTES)
      .then((text) => {
        socket.setTimeout(0); // the request is in: the undo takes as long as it takes
        return text === null ? { ok: false as const, problem: 'This request is too large.' } : answerRequest(text, o);
      })
      .then(
        (answer) => socket.end(`${JSON.stringify(answer)}\n`),
        (error: unknown) => {
          o.record({ kind: 'failed', error: failureKind(error) });
          socket.destroy();
        },
      );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.path, () => resolve());
  });
  chmodSync(o.path, 0o600); // its folder is the user's alone already; the socket says so too
  return {
    close: async () => {
      const closed = new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      for (const socket of open) socket.destroy(); // stopping ends every connection, answered or not
      await closed;
      rmSync(o.path, { force: true });
    },
  };
}

/** What the command says when the service's answer can't be read (it ended while answering). */
const UNREADABLE_ANSWER = 'The service’s answer can’t be read: see the agent’s log, then check with --dry-run.';

/** What connecting says when no service listens: no socket, one a service left as it ended, a file in its place. */
const NO_SERVICE = ['ENOENT', 'ECONNREFUSED', 'ENOTSOCK'];

/**
 * [AGENT-28] Asks the service listening at `path`: its answer, or, with none listening (no socket, or one left by a
 * service that ended), that the service isn't running.
 */
export async function askControl(path: string, request: UndoRequest): Promise<ControlAnswer> {
  const problem = controlPathProblem(path);
  if (problem) return { ok: false, problem };
  const socket = createConnection(path);
  const connected = await new Promise<boolean>((resolve, reject) => {
    socket.once('connect', () => resolve(true));
    socket.once('error', (error: NodeJS.ErrnoException) =>
      NO_SERVICE.includes(error.code ?? '') ? resolve(false) : reject(error),
    );
  });
  if (!connected) return { ok: false, problem: NOT_RUNNING_TEXT };
  socket.end(JSON.stringify(request));
  const text = (await readAll(socket, Infinity)) as string; // null only past a limit, and this one has none
  const answer = CONTROL_ANSWER.safeParse(parseJson(text));
  return answer.success ? answer.data : { ok: false, problem: UNREADABLE_ANSWER };
}
