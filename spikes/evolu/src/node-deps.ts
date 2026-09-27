// Headless Evolu platform for Node (G5): a port of @evolu/react-native's in-process
// createEvoluDeps, with better-sqlite3 as the driver and Node 24's built-in
// navigator.locks, WebSocket, BroadcastChannel and MessageChannel.
import {
  assertNonNullable,
  createBroadcastChannel,
  createConsole,
  createConsoleStoreOutput,
  createMessageChannel,
  createMessagePort,
  createRandomBytes,
  createRun,
  createSharedWorker,
  createWebSocket,
  createWorker,
  waitForAbort,
  type SharedWorkerSelf,
} from "@evolu/common";
import {
  createEvoluDeps as createCommonEvoluDeps,
  initSharedWorker,
  startDbWorker,
  type CreateDbWorker,
  type DbWorker,
  type DbWorkerInit,
  type EvoluDeps,
  type SharedWorker,
  type SharedWorkerInput,
  type SharedWorkerOutput,
} from "@evolu/common/local-first";
import { createBetterSqliteDriver } from "@evolu/nodejs";
import { installPolyfills } from "@evolu/common/polyfills";

// Node 24 lacks Map.prototype.getOrInsertComputed and friends, which Evolu uses.
installPolyfills();

let sharedWorkerSelf: SharedWorkerSelf<SharedWorkerInput, SharedWorkerOutput> | null = null;

export const createNodeEvoluDeps = (): EvoluDeps => {
  const lockManager = navigator.locks;

  const createWorkerRun = () => {
    const consoleStoreOutput = createConsoleStoreOutput();
    return createRun({
      console: createConsole({ output: consoleStoreOutput }),
      consoleStoreOutputEntry: consoleStoreOutput.entry,
      createBroadcastChannel,
      createMessageChannel,
      createMessagePort,
      createWebSocket,
      createSqliteDriver: createBetterSqliteDriver,
      lockManager,
      randomBytes: createRandomBytes(),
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

  return createCommonEvoluDeps({
    createDbWorker,
    createBroadcastChannel,
    createMessageChannel,
    lockManager,
    reloadApp: () => {},
    sharedWorker,
  });
};
