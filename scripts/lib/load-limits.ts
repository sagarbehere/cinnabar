/**
 * ADR 217: the test time limits judged by the machine's load, every setting in this one place so it can be tuned. A
 * wait in a correctness test only catches a hang, so the full run stretches it by `TIMEOUT_FACTOR`, and a slow machine
 * (`E2E_SLOW_MACHINE`, the VPS) by `SLOW_MACHINE_FACTOR`: Playwright's waits and the hang bounds (`slowMachineMs`,
 * `hangBoundMs`); Vitest's per-test limit is a replica test's there (`unitTestTimeoutMs`), and its own `scaledTimeout`
 * bounds take the full run's factor alone. A performance
 * budget counts only when measured on a quiet machine: a miss while the 1-minute load average is above
 * `LOAD_BUSY_FRACTION` of the cores is retried once the load falls, waiting up to `LOAD_QUIET_WAIT_MIN` minutes.
 * Each environment variable overrides its default for one run.
 */
import { cpus } from 'node:os';
import { slowMachine } from '../../tests/e2e/support/server';
import { REPLICA_TEST_MS } from './paths';

type Env = Record<string, string | undefined>;

/** The environment variables that override the defaults, by what they set. */
export const LOAD_ENV = {
  timeoutFactor: 'TIMEOUT_FACTOR',
  busyFraction: 'LOAD_BUSY_FRACTION',
  quietWaitMinutes: 'LOAD_QUIET_WAIT_MIN',
} as const;

/** How much the full run stretches the correctness tests' timeouts; elsewhere they are as written. */
const FULL_RUN_TIMEOUT_FACTOR = 5;
/**
 * How much a slow machine stretches a test's waits and bounds, its own countdowns too: ×3 left [UI-46]'s "removes it at
 * once" (within half a countdown) failing 1 run in 20 on the loaded VPS.
 */
const SLOW_MACHINE_FACTOR = 5;
/** The share of the cores above which the 1-minute load average counts as busy. */
const BUSY_FRACTION = 0.5;
/** How long a budget missed under load waits for a quiet machine before it is left unmeasured. */
const QUIET_WAIT_MINUTES = 10;

/** A setting from `env`, or `fallback` when unset; anything but a positive number is refused, so a typo can't pass silently. */
function setting(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!(value > 0)) throw new Error(`${name}=${raw}: expected a positive number`);
  return value;
}

/** The factor a timeout is stretched by in this run: `TIMEOUT_FACTOR`, which the full run sets, or 1. */
export const timeoutFactor = (env: Env = process.env): number => setting(env, LOAD_ENV.timeoutFactor, 1);

/** A timeout of `ms` as this run takes it. */
export const scaledTimeout = (ms: number, env: Env = process.env): number => Math.round(ms * timeoutFactor(env));

/** `ms` as this machine takes it: stretched on a slow machine, as written elsewhere. */
export const slowMachineMs = (ms: number, env: Env = process.env): number =>
  slowMachine(env) ? ms * SLOW_MACHINE_FACTOR : ms;

/**
 * A bound on waiting (a test's, an expect's, a poll's) as this run on this machine takes it: it only catches a hang, so a
 * slow machine and the full run both stretch it. The configs' defaults and the tests' own bounds (`hangMs`) alike.
 */
export const hangBoundMs = (ms: number, env: Env = process.env): number => scaledTimeout(slowMachineMs(ms, env), env);

/**
 * Vitest's own test timeout: 5 s as a bound. On a slow machine every test file runs at once on a few shared cores, where a
 * test that takes under 1 s alone passed 5 s (the large-dataset check, `tests/integration/fixture.test.ts`): there it is a
 * replica test's (`REPLICA_TEST_MS`, 30 s), as measured, which is more than the slow machine's factor gives.
 */
export const unitTestTimeoutMs = (env: Env = process.env): number =>
  slowMachine(env) ? replicaTimeoutMs(env) : hangBoundMs(5_000, env);

/** The factor the full run passes its steps: the default, unless the full run itself was started with one. */
export const fullRunTimeoutFactor = (env: Env = process.env): number =>
  setting(env, LOAD_ENV.timeoutFactor, FULL_RUN_TIMEOUT_FACTOR);

/** The 1-minute load average above which the machine counts as busy. */
export const busyLoad = (env: Env = process.env, cores = cpus().length): number =>
  cores * setting(env, LOAD_ENV.busyFraction, BUSY_FRACTION);

/** How long a budget missed under load waits for the machine to go quiet. */
export const quietWaitMs = (env: Env = process.env): number =>
  setting(env, LOAD_ENV.quietWaitMinutes, QUIET_WAIT_MINUTES) * 60_000;

/** A test of replicas' timeout as this run takes it (`REPLICA_TEST_MS`, stretched in the full run). */
export const replicaTimeoutMs = (env: Env = process.env): number => scaledTimeout(REPLICA_TEST_MS, env);
