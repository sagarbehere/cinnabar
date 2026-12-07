// [AGENT-01] [AGENT-18] [AGENT-34] `cinnabar-agent serve`: the installation's replica opened under its lock, and the
// service over it, its settings read again as they change, its records in the folder's audit log and diagnostic lines.
import type { Clock } from '@cinnabar/core';
import { versionText } from '@cinnabar/core/app-info';
import { existsSync, readFileSync } from 'node:fs';
import { createRecorder } from './audit';
import { installationFiles } from './installation';
import { takeLock } from './lock';
import { createAgentLog } from './log';
import { openReplica, type Replica } from './replica';
import { settingsSource, startService } from './service';
import { readSettings } from './settings';
import { servedTools } from './tools';

/** What `serve` says when the installation has joined no account. */
const NOT_JOINED = 'This installation hasn’t joined an account: cinnabar-agent join first.';

/** The phrase and the settings `serve` starts from, or an error saying why it can't. */
function joinedInstallation(dir: string): { phrase: string; relay: string; port: number } {
  const files = installationFiles(dir);
  if (!existsSync(files.phrase) || !existsSync(files.settings)) throw new Error(NOT_JOINED);
  const file = readSettings(readFileSync(files.settings, 'utf8'));
  if ('problem' in file) throw new Error(file.problem);
  if (file.read.relay === null) throw new Error(NOT_JOINED);
  return { phrase: readFileSync(files.phrase, 'utf8').trim(), relay: file.read.relay, port: file.read.port };
}

/** The service over an open replica: its port and how to stop it. */
async function serviceOver(dir: string, replica: Replica, port: number, log: ReturnType<typeof createAgentLog>) {
  const files = installationFiles(dir);
  return startService({
    port,
    settings: settingsSource(files.settings, (problem) => log.warn('The settings can’t be read.', { problem })),
    tools: servedTools({ runner: replica.runner, sync: replica.sync }),
    caughtUp: replica.caughtUp,
    record: createRecorder(files.audit, log),
  });
}

/**
 * [AGENT-01] Starts the agent on the installation in `dir`: takes its lock (one process holds the replica, [AGENT-33]),
 * opens the replica and serves it on 127.0.0.1. Resolves with the port once it listens; `stop` ends it all.
 */
export async function startAgent(
  dir: string,
  o: { clock: Clock },
): Promise<{ port: number; stop: () => Promise<void> }> {
  const joined = joinedInstallation(dir);
  const files = installationFiles(dir);
  const log = createAgentLog(files.log);
  const release = takeLock(files.lock);
  let replica: Replica | undefined;
  try {
    log.info('The agent started.', { version: versionText(null) });
    replica = await openReplica({ dir, phrase: joined.phrase, relay: joined.relay, logger: log, clock: o.clock });
    const service = await serviceOver(dir, replica, joined.port, log);
    const open = replica;
    return {
      port: service.port,
      stop: async () => {
        await service.close();
        await open.close();
        release();
        log.info('The agent stopped.');
      },
    };
  } catch (error) {
    await replica?.close();
    release();
    throw error;
  }
}
