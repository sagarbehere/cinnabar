/**
 * The structural lint rules (ADR 046), checked by `npm run arch:check` against its baseline
 * (scripts/arch/baseline.json), on top of everything in eslint.config.js. Size limits count lines of
 * code (no blank lines or comments). An exception needs a reason: `// eslint-disable-next-line <rule> -- <why>`.
 */
import tseslint from 'typescript-eslint';
import base from './eslint.config.js';
import {
  E2E_CODE_GLOBS,
  INFRA_CODE,
  PACKAGE_TESTS,
  PERF_BROWSER_GLOB,
  TEST_CODE,
  TEST_SUPPORT,
  VISUAL_DIR,
} from './scripts/lib/paths.ts';

/** ADR 122: verify:fast's pass (`ARCH_FAST=1`) leaves out the type-aware blocks (103 of 106 s); the full run checks them. */
const fast = process.env.ARCH_FAST === '1';
const typeAware = (c) =>
  Boolean(c.languageOptions?.parserOptions?.project || c.languageOptions?.parserOptions?.projectService);

const PRODUCT = ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'];
/** Size limits and complexity skip test code (ADR 123: one list). */
const NOT_TESTS = TEST_CODE;

const config = tseslint.config(
  ...base,
  // ADR 215 (amended 2026-11-23): a comment or test title explains the code, not its history; a ratchet, counted per file (the plugin is eslint.config.js's)
  {
    files: ['**/*.{ts,vue,js,mjs,cjs}'],
    rules: { 'cinnabar/history-reference': 'error' },
  },
  {
    files: [...PRODUCT, 'scripts/**/*.ts', INFRA_CODE],
    ignores: NOT_TESTS,
    rules: {
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true, IIFEs: true }],
      'max-params': ['error', 4],
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'no-empty': ['error', { allowEmptyCatch: false }],
    },
  },
  {
    files: ['**/*.vue'],
    ignores: NOT_TESTS,
    rules: { 'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: PRODUCT,
    ignores: NOT_TESTS,
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname, extraFileExtensions: ['.vue'] },
    },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  },
  // ADR 134: product code writes to the console only through the error owner (apps/app/src/errors.ts, ADR 052):
  // `reportError`, which also writes the diagnostic log's line (ADR 243), `reportLogFailure` and `consoleOnly`, so a
  // raw error is never logged in place of being shown.
  {
    files: PRODUCT,
    ignores: [...NOT_TESTS, 'apps/app/src/errors.ts'],
    rules: { 'no-console': 'error' },
  },
  // ADR 112: the app's state reads no `document` or `window`; what it needs from them is injected (`textFocused`, `watchMinute`).
  {
    files: ['apps/app/src/state/**/*.ts', 'apps/app/src/store.ts', 'apps/app/src/store-*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'document', message: "The app's state reads no DOM: inject what it needs (ADR 112)." },
        { name: 'window', message: "The app's state reads no DOM: inject what it needs (ADR 112)." },
      ],
    },
  },
  {
    files: ['scripts/**/*.ts'],
    ignores: NOT_TESTS,
    languageOptions: { parserOptions: { project: './tsconfig.scripts.json', tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  },
  // the relay a server runs, type-checked by its own project (its imports name `.ts` files, as Node runs them)
  {
    files: [INFRA_CODE],
    languageOptions: { parserOptions: { project: './tsconfig.infra.json', tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  },
  // Tests leave no promise floating either (ADR 097): an un-awaited assertion can't fail its test. Each
  // test file is linted with the project that type-checks it; the size limits above still skip tests.
  ...[
    { files: [...PACKAGE_TESTS, ...TEST_SUPPORT], ignores: ['packages/ui/**'], project: true },
    { files: ['packages/ui/src/**/*.test.ts', 'scripts/**/*.test.ts'], project: './tsconfig.scripts.json' },
    { files: E2E_CODE_GLOBS, project: './tsconfig.e2e.json' }, // the browser benchmark is end-to-end code (ADR 178, R-325)
    {
      files: ['tests/integration/**/*.ts', 'tests/sync/**/*.ts', 'tests/perf/**/*.ts', `${VISUAL_DIR}/**/*.ts`],
      ignores: [PERF_BROWSER_GLOB],
      project: './tsconfig.tests.json',
    },
  ].map(({ project, ...scope }) => ({
    ...scope,
    languageOptions: {
      parserOptions:
        project === true
          ? { projectService: true, tsconfigRootDir: import.meta.dirname }
          : { project, tsconfigRootDir: import.meta.dirname },
    },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  })),
);

const rulesOf = (blocks) => new Set(blocks.flatMap((c) => Object.keys(c.rules ?? {})));
const untyped = rulesOf(config.filter((c) => !typeAware(c)));
/** The rules only the type-aware blocks hold: what verify:fast's pass leaves to the full run (ADR 122; `FULL_RUN_ONLY` reads it). */
export const TYPE_AWARE_ONLY = [...rulesOf(config.filter(typeAware))].filter((r) => !untyped.has(r)).sort();

export default fast ? config.filter((c) => !typeAware(c)) : config;
