// ADR 065, ADR 257: the full run (`verify:commit`) holds a lock while it runs, and `verify:fast` (or another full run)
// waits for it, so one tier's load can't slow the other's timing-sensitive tests; so do `npm test`, `npm run typecheck`
// and `npm run arch:check` started by hand (ADR 085). Per machine, in the test-impact folder every checkout shares. The
// lock is the system's (`@cinnabar/storage/process-lock`): held for the run's life, ended with it however it ends.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { isHeld, LockFile, tryLock } from '@cinnabar/storage/process-lock';
import { isRunning } from '../lib/temp-dir';
import { impactDir } from './paths';

/** The running full run's id, given to every step it starts, so they don't wait for it (ADR 085, ADR 257). */
export const FULL_RUN_ENV = 'CINNABAR_FULL_RUN';

/** What a full run's record says of it, written once it holds the lock: for the words and the exemption only. */
interface RunRecord {
  pid: number;
  commit: string;
  startedAt: string;
  run: string;
}

/** The full run holding the lock: its record, when written and naming a running process, and how to name it. */
export interface FullRun {
  record: RunRecord | null;
  words: string;
}

/** How long taking the lock waits first, so another's brief check never sends it to sleep (ADR 257 decision 2). */
const TAKE_WAIT_MS = 1000;
/** How often a waiter asks again while a full run holds the lock. */
const POLL_MS = 5_000;

/** The full run's lock in the impact folder `dir`: its name written once, for the tools and the tests that hold it. */
export const fullRunLockIn = (dir: string): LockFile => new LockFile(dir, 'full-run.lock.sqlite');
const fullRunLock = (): LockFile => fullRunLockIn(impactDir());
const recordFile = (): string => join(impactDir(), 'full-run.json');

/** A record read whole, or null: none yet, half-written, or not a record. */
function parseRecord(text: string | null): RunRecord | null {
  if (text === null) return null;
  let r: Partial<RunRecord>;
  try {
    r = JSON.parse(text) as Partial<RunRecord>;
  } catch {
    return null; // not a record (it is written whole, by a rename): the run is named without its details
  }
  return r !== null &&
    typeof r === 'object' &&
    typeof r.pid === 'number' &&
    typeof r.commit === 'string' &&
    typeof r.startedAt === 'string' &&
    typeof r.run === 'string'
    ? (r as RunRecord)
    : null;
}

/** The record's text, or null when there is none. */
function readRecord(): string | null {
  try {
    return readFileSync(recordFile(), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * How a run holding the lock is named: by its record when that names a running process (an earlier run's, left until
 * this one writes its own, names one that ended), else as a full run not yet named.
 */
export function runOf(text: string | null, running: (pid: number) => boolean = isRunning): FullRun {
  const found = parseRecord(text);
  const record = found && running(found.pid) ? found : null;
  return {
    record,
    words: record
      ? `the full run of ${record.commit.slice(0, 7)} (started ${record.startedAt.slice(11, 16)}, pid ${record.pid})`
      : 'a full run (just started: its commit not yet known)',
  };
}

/** The full run holding the lock now, or null (the agent's hook asks it, ADR 114). */
export const runningFullRun = (): FullRun | null => (isHeld(fullRunLock()) ? runOf(readRecord()) : null);

/**
 * Waits while a full run holds the lock, saying once what it waits for. A step the full run started doesn't wait
 * (`exempt`: the run id in its environment, matched against the record, ADR 085).
 */
export async function waitForFullRun(
  who: string,
  o: { sleep?: (ms: number) => Promise<void>; exempt?: string } = {},
): Promise<void> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const exempt = o.exempt ?? process.env[FULL_RUN_ENV];
  let said = false;
  // a run not yet named exempts nothing: only a step given the id its record holds goes on
  const ours = (run: FullRun) => run.record !== null && run.record.run === exempt;
  for (let run = runningFullRun(); run !== null && !ours(run); run = runningFullRun()) {
    if (!said) {
      console.log(
        `${who}: waiting for ${run.words} to finish (ADR 065, ADR 085); a run that hangs holds it until its process is stopped`,
      );
      said = true;
    }
    await sleep(POLL_MS);
  }
}

/**
 * Takes the lock for this process, waiting while another full run holds it, then writes the run's record and puts its
 * id in the environment every step inherits. The lock is let go when the process ends, however it ends; the returned
 * release lets go sooner (tests).
 */
export async function acquireFullRunLock(
  commit: string,
  o: { sleep?: (ms: number) => Promise<void> } = {},
): Promise<() => void> {
  mkdirSync(impactDir(), { recursive: true });
  let release = tryLock(fullRunLock(), TAKE_WAIT_MS);
  while (release === null) {
    await waitForFullRun('verify:commit', o); // its own variable isn't set until it holds the lock
    release = tryLock(fullRunLock(), TAKE_WAIT_MS);
  }
  const record: RunRecord = {
    pid: process.pid,
    commit,
    startedAt: new Date().toISOString(),
    run: randomBytes(8).toString('hex'),
  };
  const fresh = `${recordFile()}.${record.run}.tmp`;
  writeFileSync(fresh, JSON.stringify(record));
  renameSync(fresh, recordFile()); // whole, so a reader never sees half of it
  process.env[FULL_RUN_ENV] = record.run; // inherited by every step this run starts (ADR 085)
  return release;
}
