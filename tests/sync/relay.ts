// The relay the sync and chaos tests run on (ADR 049 decision 4, amended by ADR 162; Q87): Evolu's own `createRelay`,
// the code `infra/relay` ships, loaded from `infra/relay`'s install (so the tests run what the relay runs, ADR 162), in
// this process on a free port, with its own SQLite database (Evolu's core, `@evolu/nodejs`'s driver) in a temporary folder. In front of it, `relayProxy` holds its replies and broadcasts on
// `hold()`. It admits every owner: the owner gate is `infra/relay`'s, tested on its own (`relay-refusals.test.ts`).
import { join } from 'node:path';
import { installPolyfills } from '@evolu/common/polyfills';
import {
  createConsole,
  createRun,
  Name,
  type CreateSqliteDriver,
  type Port,
} from '../../infra/relay/node_modules/@evolu/common/dist/src/index.js';
import { createRelay, createRelayDeps } from '../../infra/relay/node_modules/@evolu/nodejs/dist/src/index.js';
import { relayProxy } from './relay-proxy';
import { tempDir } from '../../scripts/lib/temp-dir';

// [SYNC-16] Before any Evolu code, as the real relay does (`infra/relay/relay.ts`): a test that runs only the relay
// (the browser chaos test) has no replica in Node to install them.
installPolyfills();

export interface TestRelay {
  /** `ws://127.0.0.1:<port>`: each replica syncs through it (`syncThrough`). */
  url: string;
  /** Holds every reply and broadcast until `release()`. */
  hold: () => void;
  /** Sends what was held, in order. */
  release: () => void;
  /** Nothing held, and no message received or sent for `ms`. */
  quiet: (ms: number) => boolean;
  /** What went wrong since the last call, for the harness to fail the test with (ADR 097: never a floating rejection). */
  takeErrors: () => string[];
  /** Whether something went wrong that `takeErrors` hasn't taken yet, leaving it for the harness. */
  hasErrors: () => boolean;
  close: () => Promise<void>;
  /** The relay itself, not through the proxy: as anyone on the network could reach it, for the gate's test. */
  directUrl: string;
}

/**
 * Where the proxy reaches the relay, which listens on every interface (`createRelay` names no host). By IPv6's loopback,
 * not `127.0.0.1`: on macOS a socket another test bound to `127.0.0.1` on the same port (a proxy, a server that refuses
 * with 401) coexists with the relay's and takes every `127.0.0.1` connection, so the sync tests failed at random with
 * another server's 401 or 500 (2026-11-13). macOS would let a socket bound to `::1` coexist the same way, so this holds
 * while every other test server binds `127.0.0.1` alone: `relay-proxy.test.ts` checks each `listen` in `tests/`.
 * A host without IPv6 can't run the sync tests (they fail to connect, loudly).
 */
export const relayUrlOf = (port: number): string => `ws://[::1]:${port}`;

/** Relays started by this process: each its own name, since `createRelay` looks for `<name>.db` in the working directory to decide whether to make its tables. */
let started = 0;

export async function startTestRelay(): Promise<TestRelay> {
  const dir = tempDir('relay');
  const errors: string[] = [];
  // The relay reports what it can't handle on its console; its errors fail a test (ADR 097), and so does a request it
  // can't read, which @evolu/nodejs 4.4 logs only at debug, as the client's failure: here the client is our replicas.
  const fails = (method: string, args: readonly unknown[]) =>
    method === 'error' || (method === 'debug' && args[0] === 'invalid protocol request');
  const text = (args: readonly unknown[]) => args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  /** The relay's last few debug lines, for a refusal to carry: what it made of the request (B-84). */
  const recent: string[] = [];
  const output = {
    write: ({ method, args }: { method: string; args: readonly unknown[] }) => {
      if (fails(method, args)) errors.push(`relay: ${text(args)}`);
      if (method !== 'debug') return;
      recent.push(text(args));
      if (recent.length > 5) recent.shift();
    },
  };
  const deps = createRelayDeps();
  // The shipping driver, its file in the temporary folder: the relay names its database (`<name>.db`) in its working directory.
  const createSqliteDriver: CreateSqliteDriver = (name, options) =>
    deps.createSqliteDriver(join(dir.path, name) as Name, options);
  const run = createRun({ ...deps, createSqliteDriver, console: createConsole({ level: 'debug', output }) });
  // Only the owners a connection through the proxy named are admitted: the tests' own accounts, wherever they were made
  // (a replica, a page), so the relay, which listens on every interface (`createRelay` names no host), serves no one
  // else on the network for the run's length. Within quota always, as `infra/relay`'s gate answers both (`relayGate`).
  // Without the first, `createRelay` checks no owner at all (a connection naming none is accepted, against [SYNC-15]);
  // without the second, it serves a connection's first request and then none, and says nothing.
  const admitted = new Set<string>();
  const result = await run(
    createRelay({
      port: 0 as Port /* a free one */,
      name: Name.orThrow(`relay-${process.pid}-${++started}`),
      isOwnerAllowed: (ownerId) => admitted.has(ownerId),
      isOwnerWithinQuota: () => true,
    }),
  );
  if (!result.ok) throw new Error(`the test relay didn't start: ${JSON.stringify(result.error)}`);
  const relay = result.value;
  const proxy = await relayProxy(
    relayUrlOf(relay.port),
    (status, url) =>
      errors.push(
        `relay: a connection refused with ${status} (${url}); the relay's last debug lines: ${recent.join(' | ') || 'none'}`,
      ),
    (ownerId) => admitted.add(ownerId),
  );
  return {
    url: proxy.url,
    hold: proxy.hold,
    release: proxy.release,
    quiet: proxy.quiet,
    directUrl: relayUrlOf(relay.port),
    takeErrors: () => errors.splice(0),
    hasErrors: () => errors.length > 0,
    close: async () => {
      await proxy.close();
      await relay[Symbol.asyncDispose]();
      await run[Symbol.asyncDispose]();
      dir[Symbol.dispose]();
    },
  };
}
