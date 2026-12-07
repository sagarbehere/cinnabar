// [AGENT-18] [AGENT-36] ADR 250 decisions 1, 16 and 23: the agent's replica of the account, a device of its own: opened
// from the phrase, synced through the relay, every read and write through core's agent runner (one queue, the repairs
// after each change heard, the clock in the home time zone). It never creates an account and never seeds one: an agent
// only joins (architecture §4 rule 4).
import type { Clock } from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import { createAgentRunner, hasCaughtUp, noteCaughtUp, type AgentRunner, type AgentSync } from '@cinnabar/core/agent';
import type { StorageAdapter, SyncStatus } from '@cinnabar/storage/adapter';
import { openEvoluNode } from '@cinnabar/storage/evolu/node';
import { failureKind } from '@cinnabar/storage/failure-words';
import { coreLogger } from './log';

/** Where the replica's diagnostic lines go: code words and failure kinds only, never task text ([SYNC-09]). */
export interface AgentLogger {
  warn: (message: string, data?: unknown) => void;
}

/** The replica as the service holds it: everything it reads or writes goes through `runner` (no storage of its own). */
export interface Replica {
  runner: AgentRunner;
  /** [AGENT-36] Whether it has caught up with the account once (kept on the device, so true across restarts). */
  caughtUp: () => boolean;
  /** [AGENT-36] The sync now, for `get_context`: up to date or not, and when it last was. */
  sync: () => AgentSync;
  /** Resolves once it has caught up, or after `ms`, whichever is first: with whether it has. */
  whenCaughtUp: (ms: number) => Promise<boolean>;
  close: () => Promise<void>;
}

/**
 * [AGENT-20] [AGENT-34] The agent's runner over the replica, started: core's warnings kept without their words, a failed
 * job by its name.
 */
function runnerOver(storage: StorageAdapter, clock: Clock, logger: AgentLogger): AgentRunner {
  const runner = createAgentRunner({
    storage,
    clock,
    logger: coreLogger(logger),
    jobFailed: (job, error) => logger.warn('An agent job failed.', { job, error }),
  });
  runner.start();
  return runner;
}

/**
 * [AGENT-36] The replica's sync as the tools tell it: caught up once (kept on the device), up to date now, and when it
 * last was; `whenCaughtUp` for `join`.
 */
async function watchSync(
  storage: Pick<Awaited<ReturnType<typeof openEvoluNode>>, 'localState' | 'watchSyncStatus'>,
  clock: Clock,
  logger: AgentLogger,
): Promise<Pick<Replica, 'caughtUp' | 'sync' | 'whenCaughtUp'> & { stop: () => void }> {
  let caught = await hasCaughtUp(storage.localState);
  let status: SyncStatus = { state: 'none' };
  let leftAt: string | null = null; // when it last stopped being up to date
  const waiting = new Set<() => void>();
  const stop = storage.watchSyncStatus((next) => {
    if (status.state === 'synced' && next.state !== 'synced') leftAt = clock.now();
    status = next;
    if (status.state !== 'synced' || caught) return;
    noteCaughtUp(storage.localState, next, clock.now()).then(
      (kept) => {
        caught = kept;
        for (const resolve of waiting) resolve();
      },
      (error: unknown) => logger.warn('The replica couldn’t keep that it caught up.', { error: failureKind(error) }),
    );
  });
  return {
    stop,
    caughtUp: () => caught,
    sync: () =>
      status.state === 'synced'
        ? { upToDate: true, lastUpToDate: clock.now() }
        : { upToDate: false, lastUpToDate: leftAt },
    whenCaughtUp: (ms) =>
      caught
        ? Promise.resolve(true)
        : new Promise((resolve) => {
            const done = () => {
              clearTimeout(timer);
              waiting.delete(done);
              resolve(caught);
            };
            const timer = setTimeout(done, ms);
            waiting.add(done);
          }),
  };
}

/**
 * Opens the replica in `dir` from `phrase`, syncing through `relay`. Storage faults and errors are logged by their kind,
 * never their message, which may quote a value.
 */
export async function openReplica(o: {
  dir: string;
  phrase: string;
  relay: string;
  logger: AgentLogger;
  /** The machine's clock: the runner's now, and its zone until the account has a home time zone ([AGENT-15]). */
  clock: Clock;
  /** Tests: another device in this process (`openEvoluNode`'s `isolated`). */
  isolated?: boolean;
}): Promise<Replica> {
  const storage = await openEvoluNode({
    dir: o.dir,
    appName: STORAGE_NAME,
    mnemonic: o.phrase,
    ...(o.isolated ? { isolated: true } : {}),
    faults: {
      onFault: (fault) => fault && o.logger.warn('The replica’s storage reported a fault.', { kind: fault.kind }),
      onError: (error) => o.logger.warn('The replica reported an error.', { error: failureKind(error) }),
    },
  });
  const runner = runnerOver(storage.adapter, o.clock, o.logger);
  const watch = await watchSync(storage, o.clock, o.logger);
  const stopSync = storage.syncThrough(o.relay);
  return {
    runner,
    caughtUp: watch.caughtUp,
    sync: watch.sync,
    whenCaughtUp: watch.whenCaughtUp,
    close: async () => {
      stopSync();
      watch.stop();
      await runner.settled();
      await storage.dispose();
    },
  };
}
