// Evolu in Node: a headless replica for the agent (Phase 8) and for testing the Evolu adapter.
// The SQLite driver is @evolu/nodejs's, on Evolu's SQLite core (its skiplist functions, which sync and every write
// call since Evolu 8.24); the platform deps follow @evolu/react-native's in-process createEvoluDeps (ADR 014).
import * as Evolu from '@evolu/common';
import {
  assertNonNullable,
  createBroadcastChannel,
  createConsole,
  createConsoleStoreOutput,
  createMessageChannel,
  createMessagePort,
  createRun,
  createSharedWorker,
  createWebSocket,
  createWorker,
  waitForAbort,
  type CreateSqliteDriver,
  type Name,
  type SharedWorkerSelf,
  type SqliteDriver,
} from '@evolu/common';
import {
  createEvoluDeps as createCommonEvoluDeps,
  initSharedWorker,
  startDbWorker,
  type CreateDbWorker,
  type DbWorker,
  type DbWorkerInit,
  type DeleteDatabaseFiles,
  type EvoluDeps,
  type SharedWorker,
  type SharedWorkerInput,
  type SharedWorkerOutput,
} from '@evolu/common/local-first';
import { createNodeJsSqliteDriver } from '@evolu/nodejs';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';
import { prepareEvoluPlatform } from './platform';

/**
 * `failWrites`' test of what it fails: a statement that doesn't start as a read. A `select` of one of Evolu's core functions
 * can write (`evolu_skiplist_insert`) and passes, but its transaction's `begin` fails first, as R-141's tests need.
 */
const readsOnly = (sql: string): boolean => /^\s*(select|with|pragma)\b/i.test(sql);

/**
 * `failWrites` (tests): while it says so, every statement that doesn't only read fails, as on a full disk. It is given
 * the statement, so a test can fail one write of a batch and not the others. A statement prepared once and run many
 * times (Evolu 8.24's `prepare`) is checked at each run.
 */
function failingWrites(driver: SqliteDriver, failWrites: (sql: string) => boolean): SqliteDriver {
  const check = (sql: string) => {
    if (!readsOnly(sql) && failWrites(sql))
      throw new Error('SQLITE_FULL: database or disk is full (a test made this write fail)');
  };
  return {
    ...driver,
    exec: (query) => (check(query.sql), driver.exec(query)),
    prepare: (sql) => {
      const statement = driver.prepare(sql);
      return { ...statement, exec: (...args) => (check(sql), statement.exec(...args)) };
    },
    [Symbol.dispose]: () => driver[Symbol.dispose](),
  };
}

/** A file on disk persists; Evolu says NotPersisted for memory only. */
const getDevicePersistence = () => Promise.resolve('Persisted' as const);

/** The files of a database `<name>` in Node: `<name>.db` and the journal or log SQLite keeps beside it. */
export const DATABASE_FILE_SUFFIXES = ['.db', '.db-journal', '.db-wal', '.db-shm'] as const;

/**
 * Evolu 8.26's `DeleteDatabaseFiles` in Node: the file `@evolu/nodejs` opens for `name` (`<dir>/<name>.db`, resolved as
 * it resolves it) and its journal; one that doesn't exist counts as deleted. A failure is Evolu's `UnknownError`.
 */
export const deleteNodeDatabaseFiles =
  (dir: string): DeleteDatabaseFiles =>
  (name) =>
  () => {
    try {
      for (const suffix of DATABASE_FILE_SUFFIXES) rmSync(resolve(`${join(dir, name)}${suffix}`), { force: true });
      return Promise.resolve(Evolu.ok());
    } catch (error) {
      return Promise.resolve(Evolu.err(Evolu.createUnknownError(error)));
    }
  };

/**
 * @evolu/nodejs's driver with its files in `dir` (it names `<name>.db` in the working directory), and `failWrites`. A file
 * is encrypted when Evolu asks (as the web and the relay do; better-sqlite3 ignored it), so plain SQLite tools can't read it.
 */
const createNodeSqliteDriver =
  (dir: string, failWrites?: (sql: string) => boolean): CreateSqliteDriver =>
  (name, options) => {
    const open = createNodeJsSqliteDriver(join(dir, name) as Name, options);
    return async (run) => {
      const opened = await open(run);
      return opened.ok && failWrites ? { ...opened, value: failingWrites(opened.value, failWrites) } : opened;
    };
  };

let sharedWorkerSelf: SharedWorkerSelf<SharedWorkerInput, SharedWorkerOutput> | null = null;
/** The folder of the shared worker's databases: the first instance's that isn't isolated. */
let sharedDir: string | null = null;

/**
 * The locks and broadcast channels of an instance: an isolated one's named apart, or the instances in this
 * process would find each other (Evolu: OtherBuildRunningError).
 */
function namedApart(isolated: boolean): {
  lockManager: typeof navigator.locks;
  broadcastChannel: typeof createBroadcastChannel;
} {
  const space = isolated ? `isolated-${Evolu.createId({ randomBytes: Evolu.createRandomBytes() })}:` : '';
  const lockManager: typeof navigator.locks = space
    ? {
        request: ((name: string, ...rest: unknown[]) =>
          (navigator.locks.request.bind(navigator.locks) as (...a: unknown[]) => unknown)(
            space + name,
            ...rest,
          )) as typeof navigator.locks.request,
        query: () => navigator.locks.query(),
      }
    : navigator.locks;
  const broadcastChannel: typeof createBroadcastChannel = space
    ? (name) => createBroadcastChannel(space + name)
    : createBroadcastChannel;
  return { lockManager, broadcastChannel };
}

/**
 * In-process Evolu platform for Node 24 (navigator.locks, WebSocket, BroadcastChannel built in).
 * Every instance in the process shares one shared worker, as browser tabs do, unless `isolated`: then
 * it gets its own, so it behaves as another device (the sync tests' replicas, ADR 049). Exported for a test that opens
 * databases through one set of deps that outlives them, as a window's does (`openEvoluWeb`).
 */
export function createNodeEvoluDeps(
  dir: string,
  o: { isolated?: boolean; failWrites?: (sql: string) => boolean; reportDefect?: (defect: unknown) => void } = {},
): EvoluDeps {
  const { lockManager, broadcastChannel } = namedApart(o.isolated ?? false);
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
      deleteDatabaseFiles: deleteNodeDatabaseFiles(dir),
      getDevicePersistence,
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
  return createCommonEvoluDeps({
    // Evolu's warnings and errors only: its lifecycle lines (createEvolu, leaderAcquired, …) would fill a service's
    // journal and a command's output (the agent, [AGENT-34]) with nothing anyone acts on
    console: createConsole({ level: 'warn' }),
    createDbWorker,
    createBroadcastChannel: broadcastChannel,
    createMessageChannel,
    getDevicePersistence,
    lockManager,
    reloadApp: () => {},
    sharedWorker,
  });
}

export interface OpenEvoluNodeOptions extends OpenEvoluOptions {
  /** Directory for the database file. Instances that aren't `isolated` share the process's shared worker, and so the first one's directory: another is refused. */
  dir: string;
  /** Keep the database in memory (tests). */
  memoryOnly?: boolean;
  /** Its own shared worker: another device, not another tab of this process (sync tests). */
  isolated?: boolean;
  /** Tests: while it says so, SQLite's writes fail, as on a full disk (R-141). */
  failWrites?: (sql: string) => boolean;
  /** Tests: where a worker's defect goes, such as a database that couldn't start; by default Evolu throws it from a microtask. */
  reportDefect?: (defect: unknown) => void;
}

export function openEvoluNode(o: OpenEvoluNodeOptions): Promise<OpenedEvolu> {
  prepareEvoluPlatform(globalThis as { SharedWorker?: unknown }, { isTauri: false });
  // A shared instance's database file goes in the shared worker's folder, whatever it names (ADR 163): refuse another.
  if (!o.isolated) {
    if (sharedDir === null) sharedDir = o.dir;
    else if (!o.memoryOnly && o.dir !== sharedDir) {
      throw new Error(
        `openEvoluNode: a shared instance's database would go in ${sharedDir}, not ${o.dir}; open it isolated`,
      );
    }
  }
  return openEvolu(
    createRun(
      createNodeEvoluDeps(o.dir, {
        isolated: o.isolated ?? false,
        ...(o.failWrites ? { failWrites: o.failWrites } : {}),
        ...(o.reportDefect ? { reportDefect: o.reportDefect } : {}),
      }),
    ),
    o,
  );
}
export { isRecoveryPhrase, type OpenedEvolu } from './open';
