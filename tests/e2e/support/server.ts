// What the end-to-end tests run against, decided once for the config and the tests: the dev server, or the built
// app served by `vite preview`. The full run uses the built app (E2E_BUILT=1, the owner, 2026-10-19: about 30%
// faster than the dev server, and the exact web policy); a slow machine always does (E2E_SLOW_MACHINE=1), with
// longer waits. No imports: playwright.config.ts loads it.

export const BUILT_ENV = 'E2E_BUILT';

/** The servers' ports when E2E_PORT and VISUAL_PORT don't name others: verify:fast's and a by-hand run's (the full run has its own, FULL_RUN_PORTS). */
export const DEFAULT_PORTS = { e2e: 1420, visual: 4567 } as const;
/** R-202: the one name of "a slow machine" (the VPS): longer waits everywhere, and the built app. */
export const SLOW_ENV = 'E2E_SLOW_MACHINE';

type Env = Record<string, string | undefined>;
/** A machine far slower than an M-series Mac: every wait is stretched. */
export const slowMachine = (env: Env = process.env): boolean => !!env[SLOW_ENV];
/** The tests run against the built app (its policy, its version), not the dev server. */
export const servesBuiltApp = (env: Env = process.env): boolean => slowMachine(env) || !!env[BUILT_ENV];
