// Evolu in Node: a headless replica for the agent (Phase 4) and for testing the Evolu adapter.
// The SQLite driver is adapted from @evolu/nodejs (MIT, github.com/evoluhq/evolu); we don't depend on
// that package because its optional peer dependencies can't be resolved by npm. The platform deps
// follow @evolu/react-native's in-process createEvoluDeps (ADR 014).
import * as Evolu from '@evolu/common';
import {
  assertNonNullable, constVoid, createBroadcastChannel, createConsole, createConsoleStoreOutput, createMessageChannel,
  createMessagePort, createPreparedStatementsCache, createRun, createSharedWorker, createWebSocket, createWorker, ok,
  waitForAbort, type CreateSqliteDriver, type SharedWorkerSelf, type SqliteRow,
} from '@evolu/common';
import {
  createEvolu, createEvoluDeps as createCommonEvoluDeps, initSharedWorker, startDbWorker,
  type CreateDbWorker, type DbWorker, type DbWorkerInit, type EvoluDeps, type SharedWorker, type SharedWorkerInput,
  type SharedWorkerOutput,
} from '@evolu/common/local-first';
import BetterSqlite, { type Statement } from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { createEvoluStorage, evoluTransports } from './adapter';
import { prepareEvoluPlatform } from './platform';
import { EVOLU_SCHEMA } from './schema';

/** better-sqlite3 as an Evolu SQLite driver. Files go in `dir`; memory mode keeps nothing on disk. */
export const createNodeSqliteDriver =
  (dir: string): CreateSqliteDriver =>
  (name, options) =>
  () => {
    const filename = options?.mode === 'memory' ? ':memory:' : join(dir, `${name}.db`);
    const files = options?.mode === 'memory' ? [] : [filename, `${filename}-shm`, `${filename}-wal`, `${filename}-journal`];
    using disposer = new DisposableStack();
    const db = disposer.adopt(new BetterSqlite(filename), (d) => d.close());
    const cache = disposer.use(createPreparedStatementsCache<Statement>((sql) => db.prepare(sql), constVoid));
    const selectChanges = db.prepare('select changes()').pluck();
    const disposables = disposer.move();
    return ok({
      exec: (query) => {
        const prepared = cache.get(query, true);
        if (prepared.reader) {
          const rows = prepared.all(query.parameters) as SqliteRow[];
          return { rows, changes: prepared.readonly ? 0 : (selectChanges.get() as number) };
        }
        return { rows: [], changes: prepared.run(query.parameters).changes };
      },
      export: () => {
        const file = db.serialize();
        return file.buffer instanceof ArrayBuffer ? new Uint8Array(file.buffer, file.byteOffset, file.byteLength) : new Uint8Array(file);
      },
      deleteDatabase: () => {
        using d = new DisposableStack();
        for (const f of files) d.defer(() => rmSync(f, { force: true }));
        d.use(disposables);
      },
      [Symbol.dispose]: () => disposables.dispose(),
    });
  };

let sharedWorkerSelf: SharedWorkerSelf<SharedWorkerInput, SharedWorkerOutput> | null = null;

/** In-process Evolu platform for Node 24 (navigator.locks, WebSocket, BroadcastChannel built in). */
export function createNodeEvoluDeps(dir: string): EvoluDeps {
  const lockManager = navigator.locks;
  const createWorkerRun = () => {
    const output = createConsoleStoreOutput();
    return createRun({
      console: createConsole({ output }),
      consoleStoreOutputEntry: output.entry,
      createBroadcastChannel,
      createMessageChannel,
      createMessagePort,
      createWebSocket,
      createSqliteDriver: createNodeSqliteDriver(dir),
      lockManager,
      randomBytes: Evolu.createRandomBytes(),
    });
  };
  const createDbWorker: CreateDbWorker = (): DbWorker =>
    createWorker<DbWorkerInit>((self) => {
      void createWorkerRun()(startDbWorker(self));
    });
  let sharedWorker: SharedWorker;
  if (sharedWorkerSelf) {
    const channel = createMessageChannel<SharedWorkerInput, SharedWorkerOutput>();
    assertNonNullable(sharedWorkerSelf.onConnect);
    sharedWorkerSelf.onConnect(channel.port2);
    sharedWorker = { port: channel.port1, [Symbol.dispose]: () => channel[Symbol.dispose]() };
  } else {
    sharedWorker = createSharedWorker<SharedWorkerInput, SharedWorkerOutput>((self) => {
      sharedWorkerSelf = self;
      void createWorkerRun()(async (run) => {
        await using _ = await run.ok(initSharedWorker(self));
        return await run(waitForAbort);
      });
    });
  }
  return createCommonEvoluDeps({ createDbWorker, createBroadcastChannel, createMessageChannel, lockManager, reloadApp: () => {}, sharedWorker });
}

export interface OpenEvoluNodeOptions {
  appName: string;
  mnemonic?: string;
  relays: readonly string[];
  /** Directory for the database file. */
  dir: string;
  /** Keep the database in memory (tests). */
  memoryOnly?: boolean;
  /** Evolu reports failures (bad SQL, storage problems) here instead of rejecting. */
  onError?: (error: unknown) => void;
}

export async function openEvoluNode(o: OpenEvoluNodeOptions) {
  prepareEvoluPlatform(globalThis as { SharedWorker?: unknown }, { isTauri: false });
  const secret = o.mnemonic
    ? Evolu.mnemonicToOwnerSecret(Evolu.Mnemonic.orThrow(o.mnemonic))
    : Evolu.createOwnerSecret({ randomBytes: Evolu.createRandomBytes() });
  const appOwner = Evolu.createAppOwner(secret);
  const run = createRun(createNodeEvoluDeps(o.dir));
  const errors = run.deps.evoluError;
  errors.subscribe(() => {
    const error = errors.get();
    if (error) o.onError?.(error);
  });
  const evolu = await run.ok(
    createEvolu(EVOLU_SCHEMA, {
      appName: Evolu.AppName.orThrow(o.appName),
      appOwner,
      transports: evoluTransports(o.relays),
      ...(o.memoryOnly ? { memoryOnly: true } : {}),
    }),
  );
  return { ...createEvoluStorage(evolu), mnemonic: appOwner.mnemonic ?? '' };
}
