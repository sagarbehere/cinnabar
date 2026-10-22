// Evolu in Node: a headless replica for the agent (Phase 6) and for testing the Evolu adapter.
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
  createEvoluDeps as createCommonEvoluDeps, initSharedWorker, startDbWorker,
  type CreateDbWorker, type DbWorker, type DbWorkerInit, type EvoluDeps, type SharedWorker, type SharedWorkerInput,
  type SharedWorkerOutput,
} from '@evolu/common/local-first';
import BetterSqlite, { type Statement } from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';
import { prepareEvoluPlatform } from './platform';

/**
 * better-sqlite3 as an Evolu SQLite driver. Files go in `dir`; memory mode keeps nothing on disk. `failWrites`
 * (tests): while it says so, every statement that writes fails, as on a full disk (R-141).
 */
const createNodeSqliteDriver =
  (dir: string, failWrites: () => boolean = () => false): CreateSqliteDriver =>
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
        if (failWrites()) throw new Error('SQLITE_FULL: database or disk is full (a test made this write fail)');
        return { rows: [], changes: prepared.run(query.parameters).changes };
      },
      iterate: (query, onRow) => {
        // Its own statement: onRow may run queries, which could reuse a cached one while it's busy.
        for (const row of db.prepare(query.sql).iterate(query.parameters)) if (!onRow(row as SqliteRow)) break;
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
/** The folder of the shared worker's databases: the first instance's that isn't isolated. */
let sharedDir: string | null = null;

/**
 * In-process Evolu platform for Node 24 (navigator.locks, WebSocket, BroadcastChannel built in).
 * Every instance in the process shares one shared worker, as browser tabs do, unless `isolated`: then
 * it gets its own, so it behaves as another device (the sync tests' replicas, ADR 049).
 */
function createNodeEvoluDeps(dir: string, o: { isolated?: boolean; failWrites?: () => boolean; reportDefect?: (defect: unknown) => void } = {}): EvoluDeps {
  // An isolated instance names its locks and broadcast channels apart, or the instances in this
  // process would find each other (Evolu: OtherBuildRunningError).
  const space = o.isolated ? `isolated-${Evolu.createId({ randomBytes: Evolu.createRandomBytes() })}:` : '';
  const lockManager: typeof navigator.locks = space
    ? { request: ((name: string, ...rest: unknown[]) => (navigator.locks.request.bind(navigator.locks) as (...a: unknown[]) => unknown)(space + name, ...rest)) as typeof navigator.locks.request, query: () => navigator.locks.query() }
    : navigator.locks;
  const broadcastChannel: typeof createBroadcastChannel = space ? (name) => createBroadcastChannel(space + name) : createBroadcastChannel;
  const createWorkerRun = () => {
    const output = createConsoleStoreOutput();
    return createRun({
      console: createConsole({ output }),
      consoleStoreOutputEntry: output.entry,
      createBroadcastChannel: broadcastChannel,
      createMessageChannel,
      createMessagePort,
      createWebSocket,
      createSqliteDriver: createNodeSqliteDriver(dir, o.failWrites),
      getDevicePersistence: () => Promise.resolve('Persisted' as const), // a file on disk; Evolu says NotPersisted for memory only
      lockManager,
      randomBytes: Evolu.createRandomBytes(),
      ...(o.reportDefect ? { reportDefect: o.reportDefect } : {}),
    });
  };
  const createDbWorker: CreateDbWorker = (): DbWorker =>
    createWorker<DbWorkerInit>((self) => {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Evolu's pattern for a Fiber whose outcome doesn't matter: its Run supervises it and reports a defect (Task.d.ts, "Do I have to await every Fiber?"; its own worker entries do the same)
      void createWorkerRun()(startDbWorker(self));
    });
  let sharedWorker: SharedWorker;
  if (sharedWorkerSelf && !o.isolated) {
    const channel = createMessageChannel<SharedWorkerInput, SharedWorkerOutput>();
    assertNonNullable(sharedWorkerSelf.onConnect);
    sharedWorkerSelf.onConnect(channel.port2);
    sharedWorker = { port: channel.port1, [Symbol.dispose]: () => channel[Symbol.dispose]() };
  } else {
    sharedWorker = createSharedWorker<SharedWorkerInput, SharedWorkerOutput>((self) => {
      if (!o.isolated) sharedWorkerSelf = self;
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Evolu's pattern for a Fiber whose outcome doesn't matter: its Run supervises it and reports a defect (Task.d.ts, "Do I have to await every Fiber?"; its own worker entries do the same)
      void createWorkerRun()(async (run) => {
        await using _ = await run.ok(initSharedWorker(self));
        return await run(waitForAbort);
      });
    });
  }
  return createCommonEvoluDeps({ createDbWorker, createBroadcastChannel: broadcastChannel, createMessageChannel, lockManager, reloadApp: () => {}, sharedWorker });
}

export interface OpenEvoluNodeOptions extends OpenEvoluOptions {
  /** Directory for the database file. Instances that aren't `isolated` share the process's shared worker, and so the first one's directory: another is refused. */
  dir: string;
  /** Keep the database in memory (tests). */
  memoryOnly?: boolean;
  /** Its own shared worker: another device, not another tab of this process (sync tests). */
  isolated?: boolean;
  /** Tests: while it says so, SQLite's writes fail, as on a full disk (R-141). */
  failWrites?: () => boolean;
  /** Tests: where a worker's defect goes, such as a database that couldn't start; by default Evolu throws it from a microtask. */
  reportDefect?: (defect: unknown) => void;
}

export function openEvoluNode(o: OpenEvoluNodeOptions): Promise<OpenedEvolu> {
  prepareEvoluPlatform(globalThis as { SharedWorker?: unknown }, { isTauri: false });
  // A shared instance's database file goes in the shared worker's folder, whatever it names (ADR 163): refuse another.
  if (!o.isolated) {
    if (sharedDir === null) sharedDir = o.dir;
    else if (!o.memoryOnly && o.dir !== sharedDir) {
      throw new Error(`openEvoluNode: a shared instance's database would go in ${sharedDir}, not ${o.dir}; open it isolated`);
    }
  }
  return openEvolu(createRun(createNodeEvoluDeps(o.dir, { isolated: o.isolated ?? false, ...(o.failWrites ? { failWrites: o.failWrites } : {}), ...(o.reportDefect ? { reportDefect: o.reportDefect } : {}) })), o);
}
