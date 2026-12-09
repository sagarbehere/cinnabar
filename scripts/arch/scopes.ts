// An ownership signature's shape, the scopes the signatures look in (`signatures.ts`, `test-signatures.ts`), and what none looks at.
import { E2E_HELPER_GLOB, E2E_SPEC_GLOBS, INFRA_CODE, TESTS_TS } from '../lib/paths';

export interface Signature {
  id: string;
  /** Matched line by line. */
  pattern: RegExp;
  /** A further condition on the lines around a match (for a pattern that spans lines). */
  context?: (lines: readonly string[], i: number) => boolean;
  /** Where the check applies (globs, from the repo root). */
  scope: string[];
  /** Files allowed to contain the pattern: the owner. */
  allowed: string[];
  /** What to use instead, for the message. */
  owner: string;
  /** Also look in test files, stories and test helpers (they're excluded otherwise). */
  includeTests?: boolean;
  /** Matched on the text as written, comments and all (a rule about comments); every other is matched with them blanked. */
  readsComments?: boolean;
}

export const PRODUCT = ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'];
export const COMPONENTS = ['packages/ui/src/components/**/*.vue', 'apps/*/src/**/*.vue'];
export const E2E_SPECS = E2E_SPEC_GLOBS;
/** The end-to-end helpers, one module per job (ADR 058). */
export const E2E_HELPERS = E2E_HELPER_GLOB;
export const EVERYTHING = [...PRODUCT, 'packages/*/src/**/*.css', 'scripts/**/*.{ts,mjs}', INFRA_CODE, TESTS_TS];
/** The checks themselves: their code and tests spell out the patterns they look for. */
export const CHECKER = ['scripts/arch/**', 'scripts/review/guard*'];
/** Files no signature looks at. */
export const EXCLUDED = ['**/node_modules/**', '**/dist/**', '**/generated/**'];
