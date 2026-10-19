// What the end-to-end tests run against, decided once for the config and the tests: the dev server, or the built
// app served by `vite preview`. The full run uses the built app (E2E_BUILT=1, the owner, 2026-10-19: about 30%
// faster than the dev server, and the exact web policy); a slow machine always does (E2E_SLOW_MACHINE=1), with
// longer waits. No imports: playwright.config.ts loads it.

export const BUILT_ENV = 'E2E_BUILT';

/** The tests run against the built app (its policy, its version), not the dev server. */
export const servesBuiltApp = (env: Record<string, string | undefined> = process.env): boolean => !!env.E2E_SLOW_MACHINE || !!env[BUILT_ENV];
