import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { importX } from 'eslint-plugin-import-x';
import globals from 'globals';
import pluginVue from 'eslint-plugin-vue';
import prettier from 'eslint-config-prettier/flat';
import { TEST_CODE, TEST_FILES, TESTS_DIR } from './scripts/lib/paths.ts';
import { historyReferenceRule } from './scripts/arch/history-refs.ts';

const PLATFORM_IMPORTS = {
  patterns: [
    { group: ['vue', 'vue/*', '@vue/*'], message: 'core and filter must not import Vue.' },
    { group: ['@tauri-apps/*'], message: 'core and filter must not import Tauri.' },
    { group: ['@evolu/*'], message: 'core and filter must not import Evolu. Use the StorageAdapter interface.' },
  ],
};

/** [UI-98] A time of day is shown through ui's format.ts, its one caller of core's formatters. */
const TIME_FORMATTERS = {
  name: '@cinnabar/core',
  importNames: ['formatTime', 'formatInstantTime'],
  message: 'Show a time through ui’s format.ts (formatTimeOfDay, formatDayDateTime), R-390.',
};

/** ADR 253 decision 1: the agent and the app are released apart, so each names its own version, never the other's. */
const APP_VERSION_IN_AGENT = {
  group: ['**/app-info'],
  importNames: ['APP_VERSION'],
  message: 'The agent has its own version: AGENT_VERSION (ADR 253).',
};
const AGENT_VERSION_IN_APP = {
  group: ['**/app-info'],
  importNames: ['AGENT_VERSION'],
  message: 'The app has its own version: APP_VERSION (ADR 253).',
};

export default tseslint.config(
  // ADR 215: the comment rule, known here so a reasoned exception to it reads in every lint; `eslint.arch.config.js` turns it on
  { plugins: { cinnabar: { rules: { 'history-reference': historyReferenceRule } } } },
  {
    ignores: [
      '**/node_modules/**',
      // agents' worktrees: other checkouts of this repo, each linted by its own runs (as `.prettierignore` says)
      '.claude/**',
      '**/dist/**',
      '**/dist-e2e/**',
      '**/target/**',
      // what the test tools write (gitignored, which Prettier skips and ESLint doesn't read): the full run lints while
      // its end-to-end step writes Playwright's traces here, minified JavaScript a lint must never walk into
      '**/test-results/**',
      'test-results-visual/**',
      '**/playwright-report/**',
      'traces/**',
      'coverage/**',
      '.histoire/**',
      'docs/**',
      'packages/*/src/generated/*.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] },
      globals: globals.browser,
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/attributes-order': 'off',
    },
  },
  {
    plugins: { 'import-x': importX },
    rules: {
      'import-x/no-extraneous-dependencies': 'error',
      // one import a module, types inline beside values (review 15's note: sort-values.test.ts imported ./sort-values
      // twice; 67 such pairs in 40 files). Without prefer-inline the rule never compares `import type` with a value import.
      'import-x/no-duplicates': ['error', { 'prefer-inline': true }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }], // its fix agrees with the rule above
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      // ADR 138 (review F3, F10 of 240f63db): a method signature's parameters are checked both ways, which let an untyped
      // run(command: string, args: unknown) accept a typed one; a property's are checked one way (the owner, 2026-10-18).
      '@typescript-eslint/method-signature-style': ['error', 'property'],
    },
  },
  {
    files: ['*.{js,cjs}', 'scripts/**', TESTS_DIR],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests and test support (`TEST_CODE`, ADR 123) may use the root devDependencies (vitest, fast-check, better-sqlite3).
    files: [
      ...TEST_CODE,
      ...TEST_FILES,
      'scripts/**',
      '**/vite.config.ts',
      '**/histoire.config.ts',
      '**/playwright.config.ts',
    ],
    rules: {
      'import-x/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true,
          packageDir: [
            import.meta.dirname,
            ...['filter', 'storage', 'core', 'ui'].map((p) => `${import.meta.dirname}/packages/${p}`),
            ...['app', 'agent'].map((a) => `${import.meta.dirname}/apps/${a}`),
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/**', 'packages/filter/**'],
    rules: { 'no-restricted-imports': ['error', PLATFORM_IMPORTS] },
  },
  {
    // [UI-98] R-390: a time of day is shown through ui's format.ts (`formatTimeOfDay`, `formatDayDateTime`, the chips and
    // panes), its one caller of core's formatters, so a date and its time are joined in one place.
    files: ['packages/ui/src/**/*.{ts,vue}'],
    ignores: ['packages/ui/src/logic/format.ts', ...TEST_FILES],
    rules: { 'no-restricted-imports': ['error', { paths: [TIME_FORMATTERS] }] },
  },
  // ESLint keeps one set of a rule's options per file, the last block's, so each group below names every restriction
  // that applies to it: [UI-98]'s in each app's code, ADR 253's version in each app's code and tests, the platform's in core.
  {
    files: ['apps/app/src/**/*.{ts,vue}'],
    ignores: TEST_FILES,
    rules: { 'no-restricted-imports': ['error', { paths: [TIME_FORMATTERS], patterns: [AGENT_VERSION_IN_APP] }] },
  },
  {
    files: ['apps/agent/src/**/*.ts'],
    ignores: TEST_FILES,
    rules: { 'no-restricted-imports': ['error', { paths: [TIME_FORMATTERS], patterns: [APP_VERSION_IN_AGENT] }] },
  },
  {
    files: ['apps/agent/**/*.{test,spec}.ts', 'scripts/*agent*.ts', 'scripts/lib/*agent*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [APP_VERSION_IN_AGENT] }] },
  },
  {
    files: ['packages/core/src/agent/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...PLATFORM_IMPORTS.patterns, APP_VERSION_IN_AGENT] }] },
  },
  {
    // ADR 159: the store builds each module after everything it calls; a lambda reaching one built later is refused.
    files: ['apps/app/src/store.ts', 'apps/app/src/store-*.ts'],
    rules: {
      '@typescript-eslint/no-use-before-define': [
        'error',
        { variables: true, functions: false, classes: true, typedefs: false },
      ],
    },
  },
  // ADR 215: Prettier lays the code out, so the rules about layout are off (last, so nothing turns them back on).
  prettier,
  // ...except this one, which catches a bug rather than a layout: a line that runs on into the next as one expression.
  // Safe beside Prettier, which keeps semicolons.
  { rules: { 'no-unexpected-multiline': 'error' } },
);
