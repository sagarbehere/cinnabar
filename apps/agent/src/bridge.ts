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
import { mcpAddress } from './settings';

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
  return { url: new URL(mcpAddress(file.read.port)), secret };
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

/** What the bridge runs with: the app's side, where to send (read again when needed), and a line for the app's log. */
export interface BridgeOptions {
  app: Transport;
  /** [AGENT-44] The service's address and the token's secret as they are now (`bridgeTarget`): read at the first message and after a failed request. */
  target: () => BridgeTarget;
  /** A line for the app's log of this server (standard error); never a secret or a message's content. */
  note: (line: string) => void;
}

/**
 * [AGENT-44] Starts passing messages between the app and the service, each request answered with why while the bridge
 * has no target. Resolves once the app's side is started; `closed` resolves when the app's side closes (the app ended
 * it), the service's session ended with it.
 */
export async function startBridge(o: BridgeOptions): Promise<{ closed: Promise<void> }> {
  const { app, note } = o;
  let resolveClosed: () => void;
  const closed = new Promise<void>((resolve) => (resolveClosed = resolve));
  const toApp = (m: JSONRPCMessage): void => {
    app.send(m).catch((e: unknown) => note(`bridge: the app’s side couldn’t take a message (${String(e)})`));
  };
  const failed = (doing: string) => (e: unknown) => note(`bridge: couldn’t ${doing} (${String(e)})`);
  app.onerror = (e) => note(`bridge: the app’s side: ${e.message}`);
  const service = new PassThrough(o.target, toApp, note);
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

/** Where the bridge sends, the connection to it, and the requests sent on it still awaiting their answers. */
interface Connection {
  to: { url: URL; secret: string };
  service: StreamableHTTPClientTransport;
  /** The ids of requests sent here and not yet answered: a replaced connection closes only once none is left. */
  pending: Set<JSONRPCRequest['id']>;
  /** Replaced by a connection to a new port or secret: closed once its last answer has come. */
  retired: boolean;
}

/**
 * [AGENT-44] The service's side: the app's messages sent on, the session opened again whenever it is gone, and the
 * target read again (its port, its secret) at the first message and after a failed request.
 */
class PassThrough {
  /** The connection to the target as last read well; null until a message finds a target. */
  private connection: Connection | null = null;
  /** Connections replaced and not yet closed: their requests still awaiting answers. */
  private readonly retired = new Set<Connection>();
  /** The latest reading of the target: requests arriving together wait on one. */
  private connecting: Promise<Connection | string> | null = null;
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
    private readonly target: () => BridgeTarget,
    private readonly toApp: (m: JSONRPCMessage) => void,
    private readonly note: (line: string) => void,
  ) {}

  /** Passes one message of the app's on, answering a request that can't be with why; once more when its session was gone. */
  pass = async (m: JSONRPCMessage): Promise<void> => {
    if (isInitializeRequest(m) && isJSONRPCRequest(m)) this.initialize = m;
    if (isInitializedNotification(m)) this.initialized = m;
    await this.reopening;
    const now = this.connection ?? (await this.read());
    if (typeof now === 'string') return this.cannot(m, now);
    const before = this.reopened;
    try {
      return await this.send(now, m);
    } catch (error) {
      return this.failed(m, now, error, before);
    }
  };

  /** Sends `m` on `c`, a request kept as awaiting its answer until it comes, or the send fails. */
  private async send(c: Connection, m: JSONRPCMessage): Promise<void> {
    const id = isJSONRPCRequest(m) ? m.id : null;
    if (id !== null) c.pending.add(id);
    try {
      await c.service.send(m);
    } catch (error) {
      if (id !== null) this.answered(c, id);
      throw error;
    }
  }

  /** A request of `c`'s answered (or failed). */
  private answered(c: Connection, id: JSONRPCRequest['id']): void {
    c.pending.delete(id);
    this.closeIfDone(c);
  }

  /** A replaced connection with no request left awaiting its answer is closed. */
  private closeIfDone(c: Connection): void {
    if (!c.retired || c.pending.size > 0 || !this.retired.delete(c)) return;
    const [closed, failed] = this.closedWords(c);
    c.service.close().then(closed, failed);
  }

  /** A replaced connection's close (its last answer in, or the bridge ending), said in the app's log either way. */
  private closedWords(c: Connection): [() => void, (e: unknown) => void] {
    return [
      () => this.note(`bridge: the old connection to ${c.to.url} closed.`),
      (e: unknown) => this.note(`bridge: couldn’t close the old connection (${String(e)})`),
    ];
  }

  /** A message that couldn't be sent: the target read again, then sent again where nothing was done, else answered why. */
  private async failed(m: JSONRPCMessage, now: Connection, error: unknown, before: number): Promise<void> {
    const failure = failureOf(error, now.service.sessionId !== undefined);
    const again = await this.read(); // a port or a secret changed since: the next attempt goes there
    if (typeof again === 'string') return this.cannot(m, again);
    if (!isJSONRPCRequest(m)) return this.note(noteOf(failure)); // a notification or an answer: none is answered
    const opened = this.initialize !== null && !isInitializeRequest(m) ? this.initialize : null;
    // moved (a new port or secret, the app's session opened there already) when nothing was done (refused, gone, or
    // its old secret refused: 401): sent again there; a lost connection never is (it may have been done)
    const refusedSecret = error instanceof SdkHttpError && error.status === 401;
    if (again !== now && (failure.kind !== 'said' || refusedSecret)) return this.sendAgain(m, again, null, before);
    // a session gone or a service down, for an app that opened one: its session opened again, the request again
    if (failure.kind !== 'said' && opened !== null) return this.sendAgain(m, again, opened, before);
    this.toApp(errorAnswer(m.id, wordsOf(failure)));
  }

  /** The app ended this server: its session at the service ends too, as a client's DELETE does ([AGENT-37]). */
  end = async () => {
    for (const old of this.retired) await old.service.close().then(...this.closedWords(old)); // a failure noted: the session ends
    this.retired.clear();
    const now = this.connection;
    if (!now) return;
    await now.service
      .terminateSession()
      .catch((e: unknown) => this.note(`bridge: the session couldn’t be ended (${String(e)})`));
    await now.service.close();
  };

  /** A message that can't be passed on: a request answered with why, anything else noted. */
  private cannot(m: JSONRPCMessage, problem: string): void {
    if (isJSONRPCRequest(m)) this.toApp(errorAnswer(m.id, problem));
    else this.note(`bridge: a message couldn’t be passed on: ${problem}`);
  }

  /**
   * The target read again (at the first message, or after a failed request): the same connection while the port and
   * the secret are unchanged, else a new one, the app's session opened on it before any request uses it, and the old
   * one closed once its requests are answered; or why there is none.
   */
  private read(): Promise<Connection | string> {
    this.connecting ??= this.connect().finally(() => (this.connecting = null));
    return this.connecting;
  }

  private async connect(): Promise<Connection | string> {
    const t = this.target();
    if ('problem' in t) return t.problem;
    const old = this.connection;
    if (old && old.to.url.href === t.url.href && old.to.secret === t.secret) return old;
    const service = new StreamableHTTPClientTransport(t.url, {
      requestInit: { headers: { authorization: `Bearer ${t.secret}` } },
    });
    const fresh: Connection = { to: t, service, pending: new Set(), retired: false };
    service.onmessage = (m) => this.fromService(fresh, m);
    service.onerror = (e) => this.note(`bridge: ${e.name}: ${e.message}`);
    await service.start();
    if (old) {
      this.note(`bridge: the agent’s address or the token’s secret changed: now ${t.url}.`);
      // a request that meets it next finds the app's session there; one that can't be opened is opened when a request
      // finds it gone, as after a restart
      if (this.initialize)
        await this.reopen(fresh, this.initialize).catch((e: unknown) =>
          this.note(`bridge: the app’s session couldn’t be opened at ${t.url} yet (${failureCode(e)}).`),
        );
      old.retired = true;
      this.retired.add(old);
      this.closeIfDone(old);
    }
    this.connection = fresh;
    return fresh;
  }

  /** A message of the service's: the answer to the bridge's own `initialize` kept, any other the app's. */
  private fromService(c: Connection, m: JSONRPCMessage): void {
    const id = (m as { id?: unknown }).id;
    if ((typeof id === 'string' || typeof id === 'number') && !('method' in m)) this.answered(c, id);
    const own = typeof id === 'string' ? this.answers.get(id) : undefined;
    if (own) return own(m);
    const version = this.initialize && id === this.initialize.id && !('method' in m) ? versionOf(m) : null;
    if (version) {
      c.service.setProtocolVersion(version); // a 2025-era session's header, as the SDK's client sets it
      this.note(`bridge: the app speaks MCP ${version}, passed to ${c.to.url}`);
    }
    this.toApp(m);
  }

  /**
   * A request again, once the app's session is open again (by this request or another that failed with it); `first`
   * null for the app's own `initialize`, which opens it.
   */
  private async sendAgain(
    m: JSONRPCRequest,
    now: Connection,
    first: JSONRPCRequest | null,
    before: number,
  ): Promise<void> {
    if (first !== null && this.reopened === before)
      this.reopening = this.reopen(now, first).then(
        () => null,
        (e: unknown) => e,
      );
    const failed = first === null ? null : await this.reopening;
    try {
      if (failed !== null) throw failed;
      await this.send(now, m);
    } catch (error) {
      this.toApp(errorAnswer(m.id, wordsOf(failureOf(error, false))));
    }
  }

  /** [AGENT-44] Opens the app's session again: its `initialize` repeated under the bridge's own id, then `initialized`. */
  private async reopen(now: Connection, first: JSONRPCRequest): Promise<void> {
    const id = `bridge-reopen-${++this.reopened}`;
    try {
      const answered = new Promise<JSONRPCMessage>((resolve) => this.answers.set(id, resolve));
      await this.send(now, { ...first, id });
      const answer = await answered;
      if ('error' in answer)
        throw new SessionRefused(serviceWords(JSON.stringify(answer), 'The agent refused a session.'));
      const version = versionOf(answer);
      if (version) now.service.setProtocolVersion(version);
      if (this.initialized) await this.send(now, this.initialized);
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
