// [AGENT-43] Does an install's steps in order, stopping at the first that fails with what was done and what wasn't;
// `--dry-run` lists them instead. A command it runs has the person's terminal, so `forget` can ask.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { stepText, type InstallStep } from './steps';

/** How a step reaches the machine: running a command (its argv), the file system being Node's own. */
export interface Machine {
  run: (argv: readonly string[]) => void;
  /** Whether a command, run quietly, succeeds (exits 0). */
  succeeds: (argv: readonly string[]) => boolean;
  /** Waits `ms`. */
  pause: (ms: number) => void;
}

/** The process's own machine: a command run with the terminal, its failure thrown. */
export const processMachine: Machine = {
  run: (argv) => void execFileSync(argv[0]!, argv.slice(1), { stdio: 'inherit' }),
  succeeds: (argv) => {
    const r = spawnSync(argv[0]!, argv.slice(1), { stdio: 'ignore' });
    if (r.error) throw r.error; // not run at all: no answer either way
    return r.status === 0;
  },
  pause: (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms), // the installer runs steps in order
};

/** How often a wait asks again. */
const WAIT_STEP_MS = 500;

/** [AGENT-43] Runs the step's command until it fails, or fails itself once its time is up. */
function waitUntilFails(step: Extract<InstallStep, { kind: 'waitUntilFails' }>, machine: Machine): void {
  for (let waited = 0; ; waited += WAIT_STEP_MS) {
    if (!machine.succeeds(step.argv)) return;
    if (waited >= step.seconds * 1000) throw new Error(`still so after ${step.seconds} s.`); // asked at the end too
    machine.pause(WAIT_STEP_MS);
  }
}

/** A folder made if missing and given its mode and owner; one of the person's own that exists keeps its mode. */
function makeFolder(step: Extract<InstallStep, { kind: 'folder' }>, machine: Machine): void {
  const existed = existsSync(step.path);
  mkdirSync(step.path, { recursive: true, mode: step.mode });
  if (!(existed && step.keepMode)) chmodSync(step.path, step.mode);
  if (step.owner) machine.run(['chown', `${step.owner}:${step.owner}`, step.path]);
}

/** A file written whole, then put in place: a reader never sees half of it. */
function writeWhole(step: Extract<InstallStep, { kind: 'write' }>): void {
  const temporary = `${step.path}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(temporary, step.text, { mode: step.mode, flag: 'wx' });
  chmodSync(temporary, step.mode);
  renameSync(temporary, step.path);
}

/** [AGENT-47] A failure unless the file holds what the step expects; its words never show the text. */
function expectFile(step: Extract<InstallStep, { kind: 'expect' }>): void {
  const text = existsSync(step.path) ? readFileSync(step.path, 'utf8') : null;
  if (text === step.text) return;
  throw new Error(
    step.as === 'read'
      ? 'another program changed it since it was read: nothing of it was written.'
      : 'it doesn’t hold what was written: another program may have written it at once.',
  );
}

function doStep(step: InstallStep, machine: Machine, say: (line: string) => void): void {
  switch (step.kind) {
    case 'say':
      return say(step.text);
    case 'run':
      return machine.run(step.argv);
    case 'waitUntilFails':
      return waitUntilFails(step, machine);
    case 'folder':
      return makeFolder(step, machine);
    case 'copy':
      if (existsSync(step.to)) throw new Error(`${step.to} exists already.`);
      return cpSync(step.from, step.to, { recursive: true, verbatimSymlinks: true, errorOnExist: true });
    case 'move':
      return renameSync(step.from, step.to);
    case 'remove':
      return rmSync(step.path, { recursive: true, force: true });
    case 'write':
      return writeWhole(step);
    case 'link':
      rmSync(step.path, { force: true });
      return symlinkSync(step.to, step.path);
    case 'expect':
      return expectFile(step);
    case 'ifMissing':
      for (const s of existsSync(step.path) ? step.otherwise : step.then) doStep(s, machine, say);
      return;
  }
}

/** [AGENT-43] A step that failed: its words, and how many steps were done before it. */
export class StepFailed extends Error {
  readonly done: number;
  constructor(message: string, done: number, cause: unknown) {
    super(message, { cause });
    this.done = done;
  }
}

/**
 * [AGENT-43] Does `steps`, or with `dryRun` lists them. A step that fails stops it, its error saying which step it was
 * and how many were done before it.
 */
export function applyPlan(
  steps: readonly InstallStep[],
  o: { dryRun: boolean; machine: Machine; say: (line: string) => void },
): void {
  if (o.dryRun) {
    o.say('It would do this, and has done nothing:');
    for (const step of steps) o.say(stepText(step, '  '));
    return;
  }
  steps.forEach((step, done) => {
    try {
      doStep(step, o.machine, o.say);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new StepFailed(`${stepText(step)} failed after ${done} of ${steps.length} steps: ${why}`, done, error);
    }
  });
}
