// [AGENT-01] [AGENT-19] ADR 250 decision 21 and the spike (§2, §5, §6): the service. Streamable HTTP on 127.0.0.1 alone,
// MCP 2026-07-28 and 2025-11-25 (served statelessly: the reads ask the person nothing), one MCP server per request,
// made for the request's token: it lists only its preset's tools ([AGENT-29]). Who may call is `access.ts`'s, checked
// before the body is read. The settings are read again when their file changes, so a token added or removed takes
// effect without a restart.
import { APP_VERSION, MCP_SERVER_NAME } from '@cinnabar/core/app-info';
import {
  AGENT_TOOLS,
  CATCHING_UP_TEXT,
  presetRefusal,
  toolsOf,
  readPreset,
  type AgentTool,
  type RefusalReason,
} from '@cinnabar/core/agent';
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { statSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { checkAccess, type AccessRefusal } from './access';
import { refusalOf } from './answer';
import { readSettings, type AgentSettings, type TokenEntry } from './settings';
import type { ToolDefinition } from './definition';
import { failureKind } from '@cinnabar/storage/failure-words';
import type { FailureKind } from '@cinnabar/storage/adapter';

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
  answer: (args: Record<string, unknown>, token: TokenEntry) => Promise<ToolAnswer>;
}

/** [AGENT-07] Why a call was refused, as the audit log keeps it: a check's or step's reason (core's), or the service's. */
type CallRefusal = RefusalReason | 'storage' | 'catching-up';

/** A call's answer: its result, the ids it found or wrote ([AGENT-07]), the step it made, and why it refused, when it did. */
export interface ToolAnswer {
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
      outcome: 'ok' | `refused:${CallRefusal}` | 'error';
      /** [AGENT-07] The ids the call named or touched. */
      ids: string[];
      /** [AGENT-07] The step a write made (unit 6); none for a read. */
      step?: string | null;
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
    return { problem: `settings.json can’t be read (${(error as NodeJS.ErrnoException).code ?? failureKind(error)}).` };
  }
}

/**
 * [AGENT-29] [AGENT-36] The MCP server for one request: the token's preset's tools among those served, each answering
 * "still catching up" until the replica has caught up once.
 */
function serverFor(token: TokenEntry, o: ServiceOptions): McpServer {
  const server = new McpServer({ name: MCP_SERVER_NAME, version: APP_VERSION });
  const preset = readPreset(token.preset);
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
      async (args: Record<string, unknown>) => {
        const tool = definition.tool.name;
        if (!o.caughtUp()) {
          o.record({ kind: 'call', token, tool, outcome: 'refused:catching-up', ids: [] });
          return refusalOf(CATCHING_UP_TEXT);
        }
        let answered: ToolAnswer;
        try {
          answered = await served.answer(args, token);
        } catch (error) {
          o.record({ kind: 'call', token, tool, outcome: 'error', ids: [] });
          throw error;
        }
        // recorded after the tool's work, outside its failure: a record that fails never turns work done into an error
        const outcome = answered.refused === undefined ? 'ok' : (`refused:${answered.refused}` as const);
        o.record({
          kind: 'call',
          token,
          tool,
          outcome,
          ids: answered.ids ?? [],
          ...(answered.step === undefined ? {} : { step: answered.step }),
        });
        return answered.result;
      },
    );
  }
  return server;
}

/**
 * [AGENT-29] A call to one of the agent's tools that the token's preset doesn't allow: its refusal, naming the preset it
 * needs, answered as a tool's error result in the request's own JSON-RPC exchange; else null.
 */
function presetRefused(body: unknown, token: TokenEntry): { id: unknown; tool: AgentTool; text: string } | null {
  const call = body as { method?: unknown; id?: unknown; params?: { name?: unknown } } | null;
  if (call?.method !== 'tools/call' || call.id === undefined) return null; // a notification is answered by none
  const tool = AGENT_TOOLS.find((t) => t.name === call.params?.name);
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
}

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
async function serve(req: IncomingMessage, res: ServerResponse, o: ServiceOptions): Promise<void> {
  const access = checkAccess(
    { host: req.headers.host, origin: req.headers.origin, authorization: req.headers.authorization },
    o.settings(),
    o.port,
  );
  if (!('token' in access)) {
    o.record({ kind: 'refused', refusal: access });
    return answerPlain(res, access.status, access.text);
  }
  if ((req.url ?? '').split('?')[0] !== MCP_PATH) return answerPlain(res, 404, 'Not found: the agent answers at /mcp.');
  const body = await bodyOf(req);
  if (body === null) {
    res.setHeader('connection', 'close'); // its body is left unread: the connection can't carry another request
    return answerPlain(res, 413, 'This request is too large.');
  }
  if (req.method === 'POST') {
    const call = parsedJson(body);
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
  const handler = createMcpHandler(() => serverFor(access.token, o));
  try {
    const request = new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method ?? 'GET',
      headers: Object.entries(req.headers).flatMap(([k, v]) =>
        v === undefined ? [] : [[k, String(v)] as [string, string]],
      ),
      // a copy as a plain Uint8Array: the web's `BodyInit` (the DOM's types, which core's testing brings in) takes no Buffer
      ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body: new Uint8Array(body) }),
    });
    const response = await handler.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body as WebReadableStream).pipe(res);
    else res.end();
  } finally {
    await handler.close();
  }
}

/** The JSON a body holds, or null when it isn't JSON (the SDK answers that itself). */
function parsedJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    return null; // not JSON: the SDK's own parse error answers it
  }
}

/**
 * [AGENT-01] Starts the service on 127.0.0.1 at `o.port` (0: a free port, for tests). Resolves once it listens, with its
 * port and how to stop it.
 */
export async function startService(o: ServiceOptions): Promise<{ port: number; close: () => Promise<void> }> {
  let port = o.port;
  const server: Server = createServer((req, res) => {
    serve(req, res, { ...o, port }).catch((error: unknown) => {
      o.record({ kind: 'failed', error: failureKind(error) });
      if (!res.headersSent) answerPlain(res, 500, 'The agent couldn’t answer this request: see its log.');
      else res.destroy();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => resolve());
  });
  port = (server.address() as { port: number }).port;
  return {
    port,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
