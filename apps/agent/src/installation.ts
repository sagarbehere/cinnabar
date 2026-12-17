// [AGENT-33] ADR 250 decision 23: joining an account and forgetting it. An installation joins once, an existing account
// only (the phrase, or an *Add a device* code's text, and the relay); `forget` removes everything it keeps. Both refuse
// while the service holds the replica (`lock.ts`).
import { AGENT_COMMAND } from '@cinnabar/core/app-info';
import { instantMs, joinPlan, oneLineName, type Clock } from '@cinnabar/core';
import { agentCommand } from './command-text';
import { DAY_MS, HOME_ZONE_NEEDED_TEXT, labelProblem } from '@cinnabar/core/agent';
import { DATABASE_FILE_SUFFIXES, isRecoveryPhrase } from '@cinnabar/storage/evolu/node';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isTemporaryOf, prepareFolder, writePrivateFile } from './folder';
import { LockFile } from '@cinnabar/storage/process-lock';
import { takeLock } from './lock';
import { openReplica, type AgentLogger } from './replica';
import { NEW_SETTINGS, readSettings, settingsText, withoutOldRemoved, type SettingsFile } from './settings';

/** The files of an installation, by what they hold ([AGENT-32]). */
export const installationFiles = (dir: string) => ({
  settings: join(dir, 'settings.json'),
  phrase: join(dir, 'phrase'),
  /** [AGENT-43] Left by `join` once it has finished and let go of the lock: what starts the service. */
  joined: join(dir, 'joined'),
  /** [AGENT-33] The service's lock (ADR 256), never removed. */
  lock: new LockFile(dir, 'service.lock.sqlite'),
  /** [AGENT-28] The running service's control socket (`control.ts`). */
  control: join(dir, 'control.sock'),
  audit: join(dir, 'audit'),
  log: join(dir, 'agent.log'),
  /** [AGENT-31] Held while a command reads, changes and writes the settings, so two at once don't lose one's change. */
  settingsLock: new LockFile(dir, 'settings.lock.sqlite'),
  /** [AGENT-46] The check for a newer agent: when it last asked, and what a good answer named. */
  updates: join(dir, 'update-check.json'),
  /** [AGENT-31] The port the running service listens on, written once it listens: `status` tells it from the setting. */
  listening: join(dir, 'listening'),
});

/**
 * [AGENT-31] Runs `job`, which reads, changes and writes the settings, holding the settings' lock: two commands at once
 * would otherwise each write what it read, one change lost. The second is refused, to be run again.
 */
export function holdingSettings<T>(dir: string, job: (held: HeldSettings) => T): T {
  const { held, release } = takeSettings(dir);
  try {
    return job(held);
  } finally {
    release();
  }
}

declare const settingsHeld: unique symbol;
/** [AGENT-31] Proof that the settings' lock of the installation at `dir` is held: only `takeSettings` makes one. */
export interface HeldSettings {
  readonly dir: string;
  readonly [settingsHeld]: true;
}

/** [AGENT-31] The settings' lock, or the refusal another command holding it gets: its proof, and how to let it go. */
function takeSettings(dir: string): { held: HeldSettings; release: () => void } {
  const release = takeLock(
    installationFiles(dir).settingsLock,
    `Another ${AGENT_COMMAND} command is changing the settings: run this again once it has.`,
  );
  return { held: { dir } as HeldSettings, release };
}

/**
 * [AGENT-31] [AGENT-32] [AGENT-25] Writes `stored` whole, readable only by the person, without the tokens removed over a
 * day before `nowMs`; only with the settings' lock held, so no other command's change is lost.
 */
export function writeSettings(held: HeldSettings, stored: Readonly<Record<string, unknown>>, nowMs: number): void {
  writePrivateFile(installationFiles(held.dir).settings, settingsText(withoutOldRemoved(stored, nowMs, DAY_MS)));
}

/** [AGENT-31] The installation's settings: a new installation's when it has none, or why they can't be read. */
export function loadSettings(dir: string): SettingsFile | { problem: string } {
  const path = installationFiles(dir).settings;
  return readSettings(existsSync(path) ? readFileSync(path, 'utf8') : settingsText(NEW_SETTINGS));
}

const ALREADY_JOINED = `This installation has joined an account already: forget it first (${agentCommand`forget`}).`;
const UNFINISHED_OTHER = `A join of another account didn’t finish here: join it again with that account’s phrase, or forget it first (${agentCommand`forget`}).`;

/** [AGENT-33] Whether the installation has joined: its phrase there and the join finished (the mark it leaves). */
export const joinState = (dir: string): 'joined' | 'unfinished' | 'not joined' => {
  const files = installationFiles(dir);
  if (!existsSync(files.phrase)) return 'not joined';
  return existsSync(files.joined) ? 'joined' : 'unfinished';
};

/** [AGENT-33] What `join` was given. */
interface JoinAsked {
  dir: string;
  /** The recovery phrase, or an *Add a device* code's text (which brings its relay). */
  phrase: string;
  relay: string;
  /** The installation's name, kept in its settings for `status`; checked as a device's name is ([DATA-09]). */
  name: string;
}

/** How `join` runs: who it runs as, its clock and log, how long it waits to catch up. */
interface JoinOptions {
  uid: number;
  clock: Clock;
  logger: AgentLogger;
  waitMs: number;
  /** Tests: another device in this process (`openEvoluNode`'s `isolated`). */
  isolated?: boolean;
  /** Tests: what opens the replica, so a failure to open can be made. */
  open?: typeof openReplica;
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
export async function joinAccount(asked: JoinAsked, o: JoinOptions): Promise<Joined> {
  prepareFolder(asked.dir, o.uid);
  const files = installationFiles(asked.dir);
  const plan = joinPlan({ phrase: asked.phrase, relay: asked.relay, current: '' }, isRecoveryPhrase);
  const nameProblem = labelProblem(asked.name);
  if (nameProblem) throw new Error(nameProblem);
  const release = takeLock(files.lock);
  let result: Joined;
  let releaseSettings = () => {};
  let held: HeldSettings;
  try {
    // [AGENT-31] the settings held from the join's read to its last write, its rollback included: a command meanwhile
    // is refused rather than undone by the rollback's restore
    ({ held, release: releaseSettings } = takeSettings(asked.dir));
    // under the lock: a second join at the same moment finds the first's phrase
    const state = joinState(asked.dir);
    if (state === 'joined') throw new Error(ALREADY_JOINED);
    // [AGENT-33] a join that didn't finish (stopped while catching up, its mark not written) is finished by the same
    // account's join; its phrase and settings stay as they are if this one fails too
    const resuming = state === 'unfinished';
    if (resuming && readFileSync(files.phrase, 'utf8').trim() !== plan.phrase) throw new Error(UNFINISHED_OTHER);
    // [AGENT-43] a mark left without a phrase (a forget or a join stopped partway) marks nothing: gone before a new join
    if (state === 'not joined') rmSync(files.joined, { force: true });
    const settings = loadSettings(asked.dir);
    if ('problem' in settings) throw new Error(settings.problem);
    const before = existsSync(files.settings) ? readFileSync(files.settings, 'utf8') : null;
    writePrivateFile(files.phrase, `${plan.phrase}\n`);
    writeSettings(
      held,
      { ...settings.stored, name: oneLineName(asked.name), relay: plan.relay },
      instantMs(o.clock.now()),
    );
    try {
      result = await joined(asked, plan, o);
    } catch (error) {
      // not joined after all: as it was before, so `join` can be tried again (a resumed one's phrase stays, unfinished)
      if (!resuming) rmSync(files.phrase, { force: true });
      if (before === null) rmSync(files.settings, { force: true });
      else writePrivateFile(files.settings, before);
      throw error;
    }
    // [AGENT-43] the mark, under the lock, so no forget comes between; a service it starts (launchd) is a new Node
    // process, which takes far longer to reach the lock than this takes to let go of it
    writePrivateFile(files.joined, '');
  } finally {
    releaseSettings();
    release();
  }
  return result;
}

/** [AGENT-33] Opens the joined replica, waits for it to catch up, and words what it found; closes it whatever happens. */
async function joined(asked: JoinAsked, plan: { phrase: string; relay: string }, o: JoinOptions): Promise<Joined> {
  const replica = await (o.open ?? openReplica)({
    dir: asked.dir,
    phrase: plan.phrase,
    relay: plan.relay,
    logger: o.logger,
    clock: o.clock,
    ...(o.isolated ? { isolated: true } : {}),
  });
  try {
    const caughtUp = await replica.whenCaughtUp(o.waitMs);
    await replica.runner.settled(); // the home time zone is read in the change's job, before its repairs
    const zone = replica.runner.zone();
    const lines = [`Joined the account. This installation is “${oneLineName(asked.name)}”.`];
    if (!caughtUp) lines.push('Still catching up with it: the service finishes that when it starts.');
    else if (zone === null) lines.push(`This account has no home time zone. ${HOME_ZONE_NEEDED_TEXT}`);
    return { caughtUp, lines };
  } finally {
    await replica.close();
  }
}

/** The database's own files, as storage names them (`<name>.db` and the journal or log beside it). */
const isDatabaseFile = (name: string) => DATABASE_FILE_SUFFIXES.some((suffix) => name.endsWith(suffix));

/**
 * [AGENT-33] Removes everything the installation keeps: the replica (its undo lists, answers and counts with it), the
 * phrase, the settings and tokens, the logs. Holds the lock while it does, so no service starts on a replica going away;
 * refused while the service runs. Returns the names removed.
 */
export function forgetInstallation(dir: string): string[] {
  const files = installationFiles(dir);
  if (!existsSync(dir)) return [];
  const release = takeLock(files.lock);
  let releaseSettings = () => {};
  try {
    releaseSettings = takeSettings(dir).release; // [AGENT-31] no command saves settings into a forgotten installation
    // [AGENT-43] the mark first: a forget stopped partway never leaves a service starting on a replica going away
    const marked = existsSync(files.joined);
    rmSync(files.joined, { force: true });
    // ADR 256 decision 3: the locks' files stay (and the journal beside a held one): one removed while held would let
    // another lock a new file of its name
    const kept = new Set(Object.values(files).flatMap((f) => (f instanceof LockFile ? [] : [f.slice(dir.length + 1)])));
    const removed = readdirSync(dir).filter(
      (name) =>
        kept.has(name) ||
        [...kept].some((of) => isTemporaryOf(name, of)) || // a write killed before its rename: the phrase's, say
        isDatabaseFile(name) ||
        /^agent\.log\.\d+$/.test(name) ||
        // an earlier version's locks and its takers' files, left by a process that ended
        /^(?:service|settings)\.lock(?:\.takeover|\.[0-9a-f]+\.new)?$/.test(name),
    );
    for (const name of removed) rmSync(join(dir, name), { recursive: true, force: true });
    return [...removed, ...(marked ? ['joined'] : [])].sort();
  } finally {
    releaseSettings();
    release();
  }
}
