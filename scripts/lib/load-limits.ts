/**
 * ADR 217: the test time limits judged by the machine's load, every setting in this one place so it can be tuned. A
 * wait in a correctness test only catches a hang, so the full run stretches it by `TIMEOUT_FACTOR`. A performance
 * budget counts only when measured on a quiet machine: a miss while the 1-minute load average is above
 * `LOAD_BUSY_FRACTION` of the cores is retried once the load falls, waiting up to `LOAD_QUIET_WAIT_MIN` minutes.
 * Each environment variable overrides its default for one run.
 */
import { cpus } from 'node:os';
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
