// [AGENT-01] [AGENT-19] ADR 250 decision 21 and the spike (§2, §5, §6): the service. Streamable HTTP on 127.0.0.1 alone,
// MCP 2026-07-28 and 2025-11-25 (served statelessly: the reads ask the person nothing), one MCP server per request,
// made for the request's token: it lists only its preset's tools ([AGENT-29]). Who may call is `access.ts`'s, checked
// before the body is read. The settings are read again when their file changes, so a token added or removed takes
// effect without a restart.
import { parsedJson } from '@cinnabar/core';
import {
  CATCHING_UP_TEXT,
  findAgentTool,
  presetRefusal,
  toolsOf,
  readPreset,
  type AgentTool,
  type CeilingRefusal,
  type RefusalReason,
} from '@cinnabar/core/agent';
import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  type AuthInfo,
  type CallToolResult,
  type InputRequiredResult,
  type ServerContext,
} from '@modelcontextprotocol/server';
import { createAsker, type Asker } from './ask';
import { Sessions } from './sessions';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Server as NetServer, type Socket } from 'node:net';
import { statSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { checkAccess, type AccessRefusal } from './access';
import { refusalOf } from './answer';
import { readSettings, type AgentSettings, type TokenEntry } from './settings';
import type { ToolDefinition } from './definition';
import { failureCode, failureKind } from '@cinnabar/storage/failure-words';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { serverInfo } from './build';

/** The path MCP is served on; every other is not found. */
const MCP_PATH = '/mcp';
/** [AGENT-19] The largest request body taken: a tool's call is a few kilobytes. */
const MAX_BODY_BYTES = 1024 * 1024;

/** A tool as the service serves it: its definition and what answers a call. */
export interface ServedTool {
  definition: ToolDefinition;
  /**
   * The call's answer, and [AGENT-07] the ids of the rows it found and touched (a view's, a task's), for the audit log:
   * only ids the account holds, never what the client sent, which may be any text.
   */
  answer: (args: Record<string, unknown>, token: TokenEntry, o?: { allowed?: number }) => Promise<ToolAnswer>;
}

/** [AGENT-07] Why a call was refused, as the audit log keeps it: a check's or step's reason (core's), or the service's. */
type CallRefusal = RefusalReason | 'storage' | 'catching-up' | 'not-allowed';

/** [AGENT-07] A call's outcome as the audit log keeps it: done, asked the person (past the ceiling), refused, or failed. */
type CallOutcome = 'ok' | 'asked:ceiling' | `refused:${CallRefusal}` | 'error';

/** A call's answer: its result, the ids it found or wrote ([AGENT-07]), the step it made, and why it refused, when it did. */
export interface ToolAnswer {
  /** [AGENT-30] Past the ceiling: its numbers, for the person's question. */
  ceiling?: CeilingRefusal;
  result: CallToolResult;
  ids?: string[];
  /** [AGENT-07] The step a write made; null when it wrote nothing; none for a read. */
  step?: string | null;
  refused?: CallRefusal;
}

/** [AGENT-07] [AGENT-34] What the service tells about each request it decided: the audit log's and the diagnostic lines' (`audit.ts`). */
export type ServiceEvent =
  | { kind: 'refused'; refusal: AccessRefusal }
  | {
      kind: 'call';
      token: TokenEntry;
      tool: string;
      outcome: CallOutcome;
      /** [AGENT-07] The ids the call named or touched. */
      ids: string[];
      /** [AGENT-07] The step a write made; none for a read. */
      step?: string | null;
      /** [AGENT-07] [AGENT-28] The person's own call, from the agent's machine (`control.ts`), for the token named. */
      by?: 'person';
    }
  /** A request the service couldn't answer: its error's kind alone, never its message ([SYNC-09]). */
  | { kind: 'failed'; error: FailureKind };

/**
 * [AGENT-31] The settings as the service uses them, read again whenever the file's identity, time or size changes; null
 * while they can't be read (`checkAccess` then refuses everything). `onProblem` hears each new problem.
 */
export function settingsSource(path: string, onProblem: (problem: string) => void): () => AgentSettings | null {
  let seen = '';
  let current: AgentSettings | null = null;
  return () => {
    const found = statSync(path, { throwIfNoEntry: false });
    const identity = found ? `${found.ino}:${found.mtimeMs}:${found.size}` : 'none';
    if (identity === seen) return current;
    seen = identity;
    const file = found ? readSettingsFile(path) : { problem: 'settings.json is missing.' };
    current = 'problem' in file ? null : file.read;
    if ('problem' in file) onProblem(file.problem);
    return current;
  };
}

/**
 * The settings file read, or why it can't be: a read that fails (no permission, a folder in its place, gone since) is a
 * problem like a damaged file, never the last settings kept, so a token removed before it can't come back.
 */
function readSettingsFile(path: string): ReturnType<typeof readSettings> {
  try {
    return readSettings(readFileSync(path, 'utf8'));
  } catch (error) {
    return { problem: `settings.json can’t be read (${failureCode(error)}).` };
  }
}

/** [AGENT-19] Who a request is, as its access check found it: the token passed with the request (`authInfoOf`). */
function callerOf(authInfo: AuthInfo | undefined): TokenEntry {
  const token = authInfo?.extra?.['token'];
  // every route passes it; were one ever to stop, the call fails rather than act as no one or as an older reading
  if (!token) throw new Error('A request reached a tool without its token.');
  return token as TokenEntry;
}

/** [AGENT-19] [AGENT-37] A request's token as the SDK carries it to the tool: its entry whole, its secret never. */
const authInfoOf = (token: TokenEntry): AuthInfo => ({
  token: token.id,
  clientId: token.id,
  scopes: [],
  extra: { token },
});

/**
 * [AGENT-29] [AGENT-36] The MCP server for a token (one request's, or a 2025-era session's): the token's preset's tools among those served, each answering
 * "still catching up" until the replica has caught up once.
 */
function serverFor(listed: TokenEntry, o: Serving): McpServer {
  const server = new McpServer(serverInfo());
  const preset = readPreset(listed.preset);
  const allowed = preset ? toolsOf(preset) : [];
  for (const served of o.tools) {
    const { definition } = served;
    if (!allowed.includes(definition.tool)) continue;
    server.registerTool(
      definition.tool.name,
      {
        title: definition.title,
        description: definition.description,
        inputSchema: definition.input,
        outputSchema: definition.output,
        annotations: { title: definition.title, ...definition.hints },
      },
      (args: Record<string, unknown>, ctx: ServerContext) => callTool(served, args, ctx, { ...o, server }),
    );
  }
  return server;
}

/**
 * [AGENT-36] [AGENT-30] [AGENT-07] One tool call, as its request's token: "still catching up" until the replica has; the
 * person's answer it carries, if it is a retry after the ceiling's question; the tool's answer, or the question when the
 * tool was refused past the ceiling and the client can ask. Recorded after the work, outside its failure.
 */
async function callTool(
  served: ServedTool,
  args: Record<string, unknown>,
  ctx: ServerContext,
  o: Serving & { server: McpServer },
): Promise<CallToolResult | InputRequiredResult> {
  const tool = served.definition.tool.name;
  // [AGENT-37] the token as this request's access check read it, never as it was when a session opened
  const token = callerOf(ctx.http?.authInfo);
  const record = (outcome: CallOutcome, answered?: ToolAnswer) =>
    o.record({
      kind: 'call',
      token,
      tool,
      outcome,
      ids: answered?.ids ?? [],
      ...(answered?.step === undefined ? {} : { step: answered.step }),
    });
  if (!o.caughtUp()) {
    record('refused:catching-up');
    return refusalOf(CATCHING_UP_TEXT);
  }
  const said = await o.asker.answerOf(ctx, { token, tool, args });
  if (said.kind === 'refused') {
    record('refused:not-allowed');
    return refusalOf(said.text);
  }
  let answered: ToolAnswer;
  try {
    answered = await served.answer(args, token, said.kind === 'allowed' ? { allowed: said.count } : {});
  } catch (error) {
    record('error');
    throw error;
  }
  if (answered.refused === 'ceiling' && answered.ceiling) {
    const declared = o.server.server.getClientCapabilities();
    const question = await o.asker.ask(ctx, { token, tool, args, over: answered.ceiling, declared });
    if (question.kind === 'question') {
      record('asked:ceiling', answered);
      return question.result;
    }
    record('refused:ceiling', answered);
    return { ...answered.result, content: [...answered.result.content, { type: 'text', text: question.text }] };
  }
  record(answered.refused === undefined ? 'ok' : `refused:${answered.refused}`, answered);
  return answered.result;
}

/**
 * [AGENT-29] A call to one of the agent's tools that the token's preset doesn't allow: its refusal, naming the preset it
 * needs, answered as a tool's error result in the request's own JSON-RPC exchange; else null.
 */
function presetRefused(body: unknown, token: TokenEntry): { id: unknown; tool: AgentTool; text: string } | null {
  const call = body as { method?: unknown; id?: unknown; params?: { name?: unknown } } | null;
  if (call?.method !== 'tools/call' || call.id === undefined) return null; // a notification is answered by none
  const tool = findAgentTool(call.params?.name);
  const text = tool ? presetRefusal(token.preset, tool) : null;
  return tool && text ? { id: call.id, tool, text } : null;
}

/** [AGENT-07] The tool a call names when its arguments are ones the tool's input schema refuses; else null. */
function invalidArguments(body: unknown, tools: readonly ServedTool[]): string | null {
  const call = body as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null;
  if (call?.method !== 'tools/call') return null;
  const served = tools.find((t) => t.definition.tool.name === call.params?.name);
  return served && !served.definition.input.safeParse(call.params?.arguments ?? {}).success
    ? served.definition.tool.name
    : null;
}

export interface ServiceOptions {
  port: number;
  settings: () => AgentSettings | null;
  tools: readonly ServedTool[];
  /** [AGENT-36] Whether the replica has caught up with the account once. */
  caughtUp: () => boolean;
  record: (event: ServiceEvent) => void;
  /** The time, for a session's idleness: the machine's unless a test gives its own. */
  now?: () => number;
  /** How often sessions are swept without a request: a minute unless a test gives its own. */
  sweepEveryMs?: number;
}

/** The service's options with what it makes for itself: the ceiling's question. */
type Serving = ServiceOptions & { asker: Asker };

/** The body, or null once it passes `MAX_BODY_BYTES` (the rest is not read). */
async function bodyOf(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const answerPlain = (res: ServerResponse, status: number, text: string) => {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(`${text}\n`);
};

/** [AGENT-19] One request: the access check, then the body, then MCP for the request's token. */
async function serve(req: IncomingMessage, res: ServerResponse, o: Serving & { sessions: Sessions }): Promise<void> {
  const access = checkAccess(
    { host: req.headers.host, origin: req.headers.origin, authorization: req.headers.authorization },
    o.settings(),
    o.port,
  );
  if (!('token' in access)) {
    o.record({ kind: 'refused', refusal: access });
    return answerPlain(res, access.status, access.text);
  }
  await o.sessions.sweep(o.settings()?.tokens ?? []); // [AGENT-37] no session outlives its token's change
  if ((req.url ?? '').split('?')[0] !== MCP_PATH) return answerPlain(res, 404, 'Not found: the agent answers at /mcp.');
  const body = await bodyOf(req);
  if (body === null) {
    res.setHeader('connection', 'close'); // its body is left unread: the connection can't carry another request
    return answerPlain(res, 413, 'This request is too large.');
  }
  if (req.method === 'POST') {
    const call = parsedJson(body.toString('utf8'))?.value; // not JSON: no call, so no tool's refusal to give
    const refused = presetRefused(call, access.token);
    if (refused) {
      o.record({ kind: 'call', token: access.token, tool: refused.tool.name, outcome: 'refused:preset', ids: [] });
      res.writeHead(200, { 'content-type': 'application/json' });
      // `resultType` as 2026-07-28 requires of a finished result; an earlier client ignores it
      const result = { ...refusalOf(refused.text), resultType: 'complete' };
      return void res.end(JSON.stringify({ jsonrpc: '2.0', id: refused.id, result }));
    }
    // [AGENT-07] the SDK refuses arguments its schema doesn't take before the tool runs: recorded here, answered there
    const invalid = invalidArguments(call, o.tools);
    if (invalid !== null)
      o.record({ kind: 'call', token: access.token, tool: invalid, outcome: 'refused:input', ids: [] });
  }
  await answerMcp(req, res, { ...o, token: access.token, body });
}

/**
 * [AGENT-01] [AGENT-37] MCP for the request's token: a 2025-era request in its session (`sessions.ts`), every other
 * statelessly, a server made for it alone.
 */
async function answerMcp(
  req: IncomingMessage,
  res: ServerResponse,
  o: Serving & { sessions: Sessions; token: TokenEntry; body: Buffer },
): Promise<void> {
  const request = new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method ?? 'GET',
    headers: Object.entries(req.headers).flatMap(([k, v]) =>
      v === undefined ? [] : [[k, String(v)] as [string, string]],
    ),
    // a copy as a plain Uint8Array: the web's `BodyInit` (the DOM's types, which core's testing brings in) takes no Buffer
    ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body: new Uint8Array(o.body) }),
  });
  // not JSON: null, which the SDK answers as no JSON-RPC message (400); `undefined` would read as no body at all and
  // send the request down the 2025 route
  const parsedBody = o.body.length ? (parsedJson(o.body.toString('utf8'))?.value ?? null) : undefined;
  const authInfo = authInfoOf(o.token);
  if (await isLegacyRequest(request.clone(), parsedBody)) {
    return pipeResponse(res, await o.sessions.handle(request, { token: o.token, body: parsedBody, authInfo }));
  }
  const handler = createMcpHandler(() => serverFor(o.token, o), { legacy: 'reject' });
  try {
    await pipeResponse(
      res,
      await handler.fetch(request, { authInfo, ...(parsedBody === undefined ? {} : { parsedBody }) }),
    );
  } finally {
    await handler.close();
  }
}

/**
 * A web response written to Node's. A client that goes away ends the stream it was reading, so the SDK hears it (a
 * 2025-era client's standing stream can then be opened again, and its keep-alive stops).
 */
async function pipeResponse(res: ServerResponse, response: Response): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return void res.end();
  res.flushHeaders(); // an event stream may send nothing for a while: its client hears it is open at once
  const body = Readable.fromWeb(response.body as WebReadableStream);
  res.on('close', () => body.destroy());
  body.pipe(res);
}

/**
 * [AGENT-01] Starts the service on 127.0.0.1 at `o.port` (0: a free port, for tests). Resolves once it listens, with its
 * port and how to stop it.
 */
export async function startService(
  o: ServiceOptions,
): Promise<{ port: number; openSessions: () => number; close: () => Promise<void> }> {
  let port = o.port;
  const serving: Serving = { ...o, asker: createAsker({ now: o.now ?? Date.now }) };
  const sessions = new Sessions({
    serverFor: (token) => serverFor(token, serving),
    now: o.now ?? Date.now,
    sweepFailed: (error) => o.record({ kind: 'failed', error: failureKind(error) }),
  });
  sessions.start(() => o.settings()?.tokens ?? null, o.sweepEveryMs);
  const server: Server = createServer((req, res) => {
    serve(req, res, { ...serving, port, sessions }).catch((error: unknown) => {
      o.record({ kind: 'failed', error: failureKind(error) });
      if (!res.headersSent) answerPlain(res, 500, 'The agent couldn’t answer this request: see its log.');
      else res.destroy();
    });
  });
  const close = closingOf(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => resolve());
  });
  port = (server.address() as { port: number }).port;
  return {
    port,
    openSessions: () => sessions.count(),
    close: () => close(() => sessions.closeAll()), // [AGENT-37] its sessions end with it
  };
}

/**
 * [AGENT-37] How the service's HTTP server closes, set up with it: no new connection, `endSessions` (whose 2025-era
 * standing streams end with them), then each connection ended as soon as it has no answer in progress, after what it
 * has written is sent (`socket.end`). Not `http.Server.close`, which destroys a connection whose answer has been ended
 * but not yet sent (a large one is cut), and holds one that goes idle afterwards (a stream's) for Node's keep-alive.
 */
export function closingOf(server: Server): (endSessions: () => Promise<void>) => Promise<void> {
  const answering = new Map<Socket, number>(); // each connection's answers begun and not yet done
  let closing = false;
  const endIfIdle = (socket: Socket) => void (closing && answering.get(socket) === 0 && socket.end());
  server.on('connection', (socket: Socket) => {
    answering.set(socket, 0);
    socket.on('close', () => answering.delete(socket));
  });
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const socket = req.socket;
    answering.set(socket, (answering.get(socket) ?? 0) + 1);
    res.on('close', () => {
      answering.set(socket, (answering.get(socket) ?? 1) - 1);
      endIfIdle(socket);
    });
  });
  return async (endSessions) => {
    closing = true;
    // net's close: no new connection, and every open one left to end as above
    const closed = new Promise<void>((resolve, reject) =>
      NetServer.prototype.close.call(server, (e?: Error) => (e ? reject(e) : resolve())),
    );
    for (const socket of answering.keys()) endIfIdle(socket);
    try {
      await endSessions();
    } finally {
      await closed;
    }
  };
}
