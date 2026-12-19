// [AGENT-01] [AGENT-18] [AGENT-34] [AGENT-28] `cinnabar-agent serve`: the installation's replica opened under its lock,
// and the service over it with its control socket (the person's undo), its settings read again as they change, its
// records in the folder's audit log and diagnostic lines.
import type { Clock } from '@cinnabar/core';
import { agentCommand } from './command-text';
import { AGENT_LINKS, AGENT_VERSION_TEXT } from './build';
import { failureCode, failureKind } from '@cinnabar/storage/failure-words';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createRecorder } from './audit';
import { controlPathProblem, startControl } from './control';
import { prepareFolder, writePrivateFile } from './folder';
import { installationFiles, joinState } from './installation';
import { takeLock } from './lock';
import { createAgentLog } from './log';
import { openReplica, type Replica } from './replica';
import { settingsSource, startService } from './service';
import { readSettings } from './settings';
import { servedTools } from './tools';
import { startUpdateChecks } from './update-check';

/** What `serve` says when a join didn't finish. */
const UNFINISHED_JOIN = `A join didn’t finish here: ${agentCommand`join`} again with the same phrase first.`;

/** What `serve` says when the installation has joined no account. */
const NOT_JOINED = `This installation hasn’t joined an account: ${agentCommand`join`} first.`;

/** The phrase and the settings `serve` starts from, or an error saying why it can't. */
function joinedInstallation(dir: string): { phrase: string; relay: string; port: number } {
  const files = installationFiles(dir);
  if (!existsSync(files.phrase) || !existsSync(files.settings)) throw new Error(NOT_JOINED);
  // [AGENT-33] a join that didn't finish isn't served: its replica may not have caught up, nor seen the account
  if (joinState(dir) === 'unfinished') throw new Error(UNFINISHED_JOIN);
  const file = readSettings(readFileSync(files.settings, 'utf8'));
  if ('problem' in file) throw new Error(file.problem);
  if (file.read.relay === null) throw new Error(NOT_JOINED);
  return { phrase: readFileSync(files.phrase, 'utf8').trim(), relay: file.read.relay, port: file.read.port };
}

/**
 * The service over an open replica, and its control socket for the person's undo ([AGENT-28]), sharing its settings and
 * its records: the port, and each part's close.
 */
async function serviceOver(
  dir: string,
  replica: Replica,
  o: { port: number; log: ReturnType<typeof createAgentLog>; clock: Clock },
): Promise<{ port: number; closes: (() => Promise<void>)[] }> {
  const files = installationFiles(dir);
  const settings = settingsSource(files.settings, (problem) => o.log.warn('The settings can’t be read.', { problem }));
  const record = createRecorder(files.audit, o.log);
  // [AGENT-46] on unless turned off; settings it can't read ask nothing, as they allow nothing
  const checks = startUpdateChecks({
    path: files.updates,
    links: AGENT_LINKS,
    on: () => settings()?.updates === true,
    clock: o.clock,
    log: o.log,
    fetch,
  });
  const service = await startService({
    port: o.port,
    settings,
    tools: servedTools({
      runner: replica.runner,
      sync: replica.sync,
      update: checks.current,
      webApp: () => settings()?.webApp ?? null, // [AGENT-49] read at each call, as the tokens are
    }),
    caughtUp: replica.caughtUp,
    record,
  }).catch(async (error: unknown) => {
    await checks.stop();
    throw error;
  });
  try {
    const control = await startControl({
      path: files.control,
      settings,
      runner: replica.runner,
      record,
      now: () => o.clock.now(),
    });
    return { port: service.port, closes: [control.close, service.close, checks.stop] };
  } catch (error) {
    await service.close();
    await checks.stop();
    throw error;
  }
}

/**
 * [AGENT-34] [SYNC-09] A fault opening, serving or closing the replica, as the person and the log are told it: by its
 * code or kind, never its message, which may quote a value.
 */
export const faultText = (doing: string, error: unknown): string =>
  failureCode(error) === 'EADDRINUSE'
    ? `The agent couldn’t ${doing}: another program uses its port (EADDRINUSE); ${agentCommand`port set <n>`} chooses another.`
    : `The agent couldn’t ${doing} (${failureCode(error)}): see its log.`;

/**
 * [AGENT-34] Closes each part in turn, even when one before it fails; each failure is logged by its kind. Resolves with
 * the first failure, or null.
 */
export async function closeEach(
  parts: readonly (() => Promise<void>)[],
  log: Pick<ReturnType<typeof createAgentLog>, 'warn'>,
): Promise<unknown> {
  let first: unknown = null;
  for (const close of parts)
    await close().catch((error: unknown) => {
      log.warn('The agent couldn’t close part of itself.', { error: failureKind(error) });
      first ??= error;
    });
  return first;
}

/**
 * [AGENT-01] [AGENT-32] Starts the agent on the installation in `dir`, a folder only `uid` uses: takes its lock (one
 * process holds the replica, [AGENT-33]), opens the replica and serves it on 127.0.0.1. Resolves with the port once it
 * listens; `stop` ends it all. Refusals say why; a fault is said by its kind (`faultText`).
 */
export async function startAgent(
  dir: string,
  o: { clock: Clock; uid: number },
): Promise<{ port: number; stop: () => Promise<void> }> {
  prepareFolder(dir, o.uid);
  const files = installationFiles(dir);
  // [AGENT-33] the lock before anything the installation holds is read: read first, a `forget` while this waited for the
  // lock would leave it a phrase that was removed, syncing the forgotten account back into the folder
  const release = takeLock(files.lock);
  let joined: ReturnType<typeof joinedInstallation>;
  try {
    joined = joinedInstallation(dir);
    const pathProblem = controlPathProblem(files.control);
    if (pathProblem) throw new Error(pathProblem);
  } catch (error) {
    release();
    throw error;
  }
  const log = createAgentLog(files.log);
  rmSync(files.listening, { force: true }); // a service that ended without stopping left its port: none listens there
  let replica: Replica | undefined;
  let closes: (() => Promise<void>)[] = [];
  try {
    log.info('The agent started.', { version: AGENT_VERSION_TEXT });
    replica = await openReplica({ dir, phrase: joined.phrase, relay: joined.relay, logger: log, clock: o.clock });
    const service = await serviceOver(dir, replica, { port: joined.port, log, clock: o.clock });
    closes = service.closes;
    writePrivateFile(files.listening, `${service.port}\n`);
    const open = replica;
    return {
      port: service.port,
      stop: async () => {
        rmSync(files.listening, { force: true });
        const failed = await closeEach([...service.closes, open.close], log);
        release();
        log.info('The agent stopped.');
        if (failed !== null) throw failed; // the command line says it by its code or kind (`faultText`)
      },
    };
  } catch (error) {
    log.warn('The agent couldn’t start.', { error: failureKind(error) });
    await closeEach(closes, log); // a service already listening stops listening too
    await replica?.close();
    release();
    throw new Error(faultText('start', error), { cause: error }); // the cause is never printed: its message may quote a value
  }
}
