// [AGENT-33] ADR 250 decision 23: joining an account and forgetting it. An installation joins once, an existing account
// only (the phrase, or an *Add a device* code's text, and the relay); `forget` removes everything it keeps. Both refuse
// while the service holds the replica (`lock.ts`).
import { joinPlan, type Clock } from '@cinnabar/core';
import { HOME_ZONE_NEEDED_TEXT, labelProblem } from '@cinnabar/core/agent';
import { isRecoveryPhrase } from '@cinnabar/storage/evolu/node';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { prepareFolder, writePrivateFile } from './folder';
import { lockProblem, takeLock } from './lock';
import { openReplica, type AgentLogger } from './replica';
import { NEW_SETTINGS, readSettings, settingsText, type SettingsFile } from './settings';

/** The files of an installation, by what they hold ([AGENT-32]). */
export const installationFiles = (dir: string) => ({
  settings: join(dir, 'settings.json'),
  phrase: join(dir, 'phrase'),
  lock: join(dir, 'service.lock'),
  audit: join(dir, 'audit'),
  log: join(dir, 'agent.log'),
});

/** [AGENT-31] The installation's settings: a new installation's when it has none, or why they can't be read. */
function loadSettings(dir: string): SettingsFile | { problem: string } {
  const path = installationFiles(dir).settings;
  return readSettings(existsSync(path) ? readFileSync(path, 'utf8') : settingsText(NEW_SETTINGS));
}

const ALREADY_JOINED = 'This installation has joined an account already: forget it first (cinnabar-agent forget).';

/** [AGENT-33] What `join` was given. */
interface JoinAsked {
  dir: string;
  /** The recovery phrase, or an *Add a device* code's text (which brings its relay). */
  phrase: string;
  relay: string;
  /** The installation's name, as a device's ([DATA-09]). */
  name: string;
}

/** [AGENT-33] What joining found: whether it caught up while it waited, and the words for the person. */
interface Joined {
  caughtUp: boolean;
  lines: string[];
}

/**
 * [AGENT-33] Joins the account: checks everything before keeping anything, keeps the phrase and the settings, then opens
 * the replica and waits up to `waitMs` for it to catch up, to say whether the account has a home time zone ([AGENT-15]).
 */
export async function joinAccount(
  asked: JoinAsked,
  o: { uid: number; clock: Clock; logger: AgentLogger; waitMs: number; isolated?: boolean },
): Promise<Joined> {
  prepareFolder(asked.dir, o.uid);
  const files = installationFiles(asked.dir);
  if (existsSync(files.phrase)) throw new Error(ALREADY_JOINED);
  const plan = joinPlan({ phrase: asked.phrase, relay: asked.relay, current: '' }, isRecoveryPhrase);
  const nameProblem = labelProblem(asked.name);
  if (nameProblem) throw new Error(nameProblem);
  const settings = loadSettings(asked.dir);
  if ('problem' in settings) throw new Error(settings.problem);
  const release = takeLock(files.lock);
  try {
    writePrivateFile(files.phrase, `${plan.phrase}\n`);
    writePrivateFile(files.settings, settingsText({ ...settings.stored, name: asked.name.trim(), relay: plan.relay }));
    const replica = await openReplica({
      dir: asked.dir,
      phrase: plan.phrase,
      relay: plan.relay,
      logger: o.logger,
      clock: o.clock,
      ...(o.isolated ? { isolated: true } : {}),
    });
    const caughtUp = await replica.whenCaughtUp(o.waitMs);
    await replica.runner.settled(); // the home time zone is read in the change's job, before its repairs
    const zone = replica.runner.zone();
    await replica.close();
    const lines = [`Joined the account as “${asked.name.trim()}”.`];
    if (!caughtUp) lines.push('Still catching up with it: the service finishes that when it starts.');
    else if (zone === null) lines.push(`This account has no home time zone. ${HOME_ZONE_NEEDED_TEXT}`);
    return { caughtUp, lines };
  } finally {
    release();
  }
}

/** The database's own files: `<name>.db` and the journal or log SQLite keeps beside it. */
const DATABASE_FILE = /\.db(?:-journal|-wal|-shm)?$/;

/**
 * [AGENT-33] Removes everything the installation keeps: the replica (its undo lists, answers and counts with it), the
 * phrase, the settings and tokens, the logs. Refused while the service runs. Returns the names removed.
 */
export function forgetInstallation(dir: string): string[] {
  const files = installationFiles(dir);
  const problem = lockProblem(files.lock);
  if (problem) throw new Error(problem);
  const kept = new Set(Object.values(files).map((f) => f.slice(dir.length + 1)));
  const removed = (existsSync(dir) ? readdirSync(dir) : []).filter(
    (name) => kept.has(name) || DATABASE_FILE.test(name) || /^agent\.log\.\d+$/.test(name),
  );
  for (const name of removed) rmSync(join(dir, name), { recursive: true, force: true });
  return removed.sort();
}
