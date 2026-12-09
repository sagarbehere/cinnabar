// [AGENT-44] `cinnabar-agent bridge`: Claude Desktop's way to the service. The app starts it and speaks MCP over
// its standard input and output; each message passes through unread, both ways, to the service over HTTP with the
// token's secret, so whatever revision the app speaks is the service's to answer. It opens no replica and takes no
// lock. When the service restarted under it, the app's session is opened again by repeating its `initialize`.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import {
  isInitializedNotification,
  isInitializeRequest,
  isJSONRPCRequest,
  SdkHttpError,
  StreamableHTTPClientTransport,
  type JSONRPCMessage,
  type JSONRPCNotification,
  type JSONRPCRequest,
  type Transport,
} from '@modelcontextprotocol/client';
import { oneLineName, parsedJson } from '@cinnabar/core';
import { agentCommand } from './command-text';
import { failureCode } from '@cinnabar/storage/failure-words';
import { LINUX_CLIENT_TEXT, type Keychain } from './keychain';
import { liveToken } from './tokens';
import { loadSettings } from './installation';

/** [AGENT-44] What every request is answered with while the service can't be reached. */
export const NOT_RUNNING_BRIDGE_TEXT = `The ${APP_DISPLAY_NAME} agent isn’t running: start it, then try again.`;

/** The JSON-RPC code of the bridge's own answers: a server's error, as the range for them allows. */
const BRIDGE_ERROR = -32000;

/** Where the bridge sends, and with which secret; or why it can't, which answers every request. */
export type BridgeTarget = { url: URL; secret: string } | { problem: string };

/**
 * [AGENT-44] The service's address from the installation's settings, and the secret of the token `name` means (as the
 * person types it) from the Keychain; or why the bridge can't reach it, which answers every request. Only where there
 * is no Keychain (Linux) is it no bridge at all: `bridgeRefusal`.
 */
export function bridgeTarget(dir: string, name: string, keychain: Keychain): BridgeTarget {
  const file = loadSettings(dir);
  if ('problem' in file) return { problem: file.problem };
  const token = liveToken(file.read, name);
  if (!token) return { problem: `No token is called “${oneLineName(name)}”: ${agentCommand`token list`} names them.` };
  let secret: string | null;
  try {
    secret = keychain.read(token.id);
  } catch (error) {
    // a locked Keychain, a question declined: said to the app on each request, rather than a server that won't start
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  if (secret === null)
    return {
      problem: `The Keychain holds no secret for the token “${token.name}”: add a token with ${agentCommand`token add <name> --preset <preset> --keychain`}.`,
    };
  return { url: new URL(`http://127.0.0.1:${file.read.port}/mcp`), secret };
}

/** [AGENT-44] The Keychain `bridge` reads, or why it can't run at all here: no Keychain (Linux), or no token named. */
export function bridgeKeychain(name: string, keychain: Keychain | null): Keychain | { problem: string } {
  if (!keychain) return { problem: `The bridge is for Claude Desktop on the Mac. ${LINUX_CLIENT_TEXT}` };
  if (!name.trim())
    return { problem: 'bridge takes --token <name>: the token whose secret the Keychain keeps for it.' };
  return keychain;
}

/** Why a message couldn't be passed on: the session gone (the service restarted), the service down, or its own words. */
export type Failure = { kind: 'gone' } | { kind: 'down' } | { kind: 'said'; text: string };

/** The service's words in a refusal: a JSON-RPC error's message, else its text. */
function serviceWords(text: string | undefined, fallback: string): string {
  const said = parsedJson(text ?? '')?.value as { error?: { message?: unknown } } | undefined;
  const message = said?.error?.message;
  if (typeof message === 'string') return message;
  return text?.trim() || fallback;
}

/**
 * Codes of a connection lost once it was made: the service may have done the request, so it is never sent again, and
 * the app is told it may have been done.
 */
const LOST_CODES = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET']);

/** [AGENT-44] A failed send as the bridge answers it. */
export function failureOf(error: unknown, inSession: boolean): Failure {
  if (error instanceof SessionRefused) return { kind: 'said', text: error.message };
  if (error instanceof SdkHttpError) {
    if (error.status === 404 && inSession) return { kind: 'gone' }; // [AGENT-37] an unknown session
    return {
      kind: 'said',
      text: serviceWords(typeof error.data.text === 'string' ? error.data.text : undefined, error.message),
    };
  }
  const code = (error as { cause?: { code?: unknown } }).cause?.code;
  if (code === 'ECONNREFUSED') return { kind: 'down' }; // nothing listening: nothing was done
  if (typeof code === 'string' && LOST_CODES.has(code))
    return {
      kind: 'said',
      text: `The connection to the agent closed before it answered (${code}): this call may have been done, so check before trying again.`,
    };
  return {
    kind: 'said',
    text: `The bridge couldn’t reach the agent (${failureCode(error)}).`,
  };
}

const errorAnswer = (id: JSONRPCRequest['id'], message: string): JSONRPCMessage => ({
  jsonrpc: '2.0',
  id,
  error: { code: BRIDGE_ERROR, message },
});

/** What the bridge runs with: the app's side, the service's address and secret, and a line for the app's log. */
export interface BridgeOptions {
  app: Transport;
  target: BridgeTarget;
  /** A line for the app's log of this server (standard error); never a secret or a message's content. */
  note: (line: string) => void;
}

/**
 * [AGENT-44] Starts passing messages between the app and the service, or, when the bridge has no target, answering each
 * request with why. Resolves once both sides are started; `closed` resolves when the app's side closes (the app ended
 * it), the service's session ended with it.
 */
export async function startBridge(o: BridgeOptions): Promise<{ closed: Promise<void> }> {
  const { app, target, note } = o;
  let resolveClosed: () => void;
  const closed = new Promise<void>((resolve) => (resolveClosed = resolve));
  const toApp = (m: JSONRPCMessage): void => {
    app.send(m).catch((e: unknown) => note(`bridge: the app’s side couldn’t take a message (${String(e)})`));
  };
  const failed = (doing: string) => (e: unknown) => note(`bridge: couldn’t ${doing} (${String(e)})`);
  app.onerror = (e) => note(`bridge: the app’s side: ${e.message}`);
  if ('problem' in target) {
    app.onmessage = (m) => {
      if (isJSONRPCRequest(m)) toApp(errorAnswer(m.id, target.problem));
    };
    app.onclose = () => resolveClosed();
  } else {
    const service = new PassThrough(target, toApp, note);
    app.onmessage = (m) => {
      service.pass(m).catch(failed('pass a message on'));
    };
    app.onclose = () => {
      // closed either way: the app has gone, and the bridge goes with it
      service.end().then(
        () => resolveClosed(),
        (e: unknown) => {
          failed('end the session')(e);
          resolveClosed();
        },
      );
    };
    await service.start();
  }
  await app.start();
  return { closed };
}

/** The reopened session's refusal, in the service's words. */
class SessionRefused extends Error {}

/** A result's protocol version: an `initialize`'s answer names the revision the session speaks. */
const versionOf = (m: JSONRPCMessage): string | null => {
  const result = (m as { result?: { protocolVersion?: unknown } }).result;
  return typeof result?.protocolVersion === 'string' ? result.protocolVersion : null;
};

/** [AGENT-44] The service's side: the app's messages sent on, the session opened again whenever it is gone. */
class PassThrough {
  private readonly service: StreamableHTTPClientTransport;
  /** The app's `initialize` and `initialized`, kept to open its session again once it is gone. */
  private initialize: JSONRPCRequest | null = null;
  private initialized: JSONRPCNotification | null = null;
  /** Counts the sessions opened again, so requests that failed together open one between them. */
  private reopened = 0;
  /** The latest opening again: its failure, or null. */
  private reopening: Promise<unknown> = Promise.resolve(null);
  /** The bridge's own requests (the repeated `initialize`), by id: their answers aren't the app's. */
  private readonly answers = new Map<string, (m: JSONRPCMessage) => void>();

  constructor(
    target: { url: URL; secret: string },
    private readonly toApp: (m: JSONRPCMessage) => void,
    private readonly note: (line: string) => void,
  ) {
    this.service = new StreamableHTTPClientTransport(target.url, {
      requestInit: { headers: { authorization: `Bearer ${target.secret}` } },
    });
    this.service.onmessage = (m) => this.fromService(m, target.url);
    this.service.onerror = (e) => note(`bridge: ${e.name}: ${e.message}`);
  }

  start = () => this.service.start();

  /** Passes one message of the app's on, answering a request that can't be with why; once more when its session was gone. */
  pass = async (m: JSONRPCMessage): Promise<void> => {
    if (isInitializeRequest(m) && isJSONRPCRequest(m)) this.initialize = m;
    if (isInitializedNotification(m)) this.initialized = m;
    await this.reopening;
    const before = this.reopened;
    try {
      return await this.service.send(m);
    } catch (error) {
      const failure = failureOf(error, this.service.sessionId !== undefined);
      if (!isJSONRPCRequest(m)) return this.note(noteOf(failure)); // a notification or an answer: none is answered
      // a session gone or a service down, for an app that opened one: its session opened again, the request again
      if (failure.kind !== 'said' && this.initialize !== null && !isInitializeRequest(m))
        return this.sendAgain(m, this.initialize, before);
      this.toApp(errorAnswer(m.id, wordsOf(failure)));
    }
  };

  /** The app ended this server: its session at the service ends too, as a client's DELETE does ([AGENT-37]). */
  end = () =>
    this.service
      .terminateSession()
      .catch((e: unknown) => this.note(`bridge: the session couldn’t be ended (${String(e)})`))
      .then(() => this.service.close());

  /** A message of the service's: the answer to the bridge's own `initialize` kept, any other the app's. */
  private fromService(m: JSONRPCMessage, url: URL): void {
    const id = (m as { id?: unknown }).id;
    const own = typeof id === 'string' ? this.answers.get(id) : undefined;
    if (own) return own(m);
    const version = this.initialize && id === this.initialize.id && !('method' in m) ? versionOf(m) : null;
    if (version) {
      this.service.setProtocolVersion(version); // a 2025-era session's header, as the SDK's client sets it
      this.note(`bridge: the app speaks MCP ${version}, passed to ${url}`);
    }
    this.toApp(m);
  }

  /** A request again, once the app's session is open again (by this request or another that failed with it). */
  private async sendAgain(m: JSONRPCRequest, first: JSONRPCRequest, before: number): Promise<void> {
    if (this.reopened === before)
      this.reopening = this.reopen(first).then(
        () => null,
        (e: unknown) => e,
      );
    const failed = await this.reopening;
    try {
      if (failed !== null) throw failed;
      await this.service.send(m);
    } catch (error) {
      this.toApp(errorAnswer(m.id, wordsOf(failureOf(error, false))));
    }
  }

  /** [AGENT-44] Opens the app's session again: its `initialize` repeated under the bridge's own id, then `initialized`. */
  private async reopen(first: JSONRPCRequest): Promise<void> {
    const id = `bridge-reopen-${++this.reopened}`;
    try {
      const answered = new Promise<JSONRPCMessage>((resolve) => this.answers.set(id, resolve));
      await this.service.send({ ...first, id });
      const answer = await answered;
      if ('error' in answer)
        throw new SessionRefused(serviceWords(JSON.stringify(answer), 'The agent refused a session.'));
      const version = versionOf(answer);
      if (version) this.service.setProtocolVersion(version);
      if (this.initialized) await this.service.send(this.initialized);
      this.note('bridge: the app’s session was gone at the agent: opened again.');
    } finally {
      this.answers.delete(id);
    }
  }
}

/** The words a request is answered with. */
function wordsOf(failure: Failure): string {
  return failure.kind === 'said' ? failure.text : NOT_RUNNING_BRIDGE_TEXT;
}

/** A line for the app's log when a notification or response couldn't be passed on (none is answered). */
const noteOf = (failure: Failure) => `bridge: a message couldn’t be passed on: ${wordsOf(failure)}`;
