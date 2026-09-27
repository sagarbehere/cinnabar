import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { importX } from 'eslint-plugin-import-x';
import globals from 'globals';

const PLATFORM_IMPORTS = {
  patterns: [
    { group: ['vue', 'vue/*', '@vue/*'], message: 'core and filter must not import Vue.' },
    { group: ['@tauri-apps/*'], message: 'core and filter must not import Tauri.' },
    { group: ['@evolu/*'], message: 'core and filter must not import Evolu. Use the StorageAdapter interface.' },
  ],
};

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/target/**', 'spikes/**', 'docs/**', 'packages/*/src/generated/*.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'import-x': importX },
    rules: {
      'import-x/no-extraneous-dependencies': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['*.{js,cjs}', 'scripts/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests and test support may use the root devDependencies (vitest, fast-check, better-sqlite3).
    files: ['**/*.test.ts', '**/*.spec.ts', '**/*.story.vue', 'packages/*/src/testing.ts', 'packages/*/src/arbitraries.ts', 'tests/**', 'scripts/**', '**/vite.config.ts', '**/histoire.config.ts', '**/playwright.config.ts'],
    rules: {
      'import-x/no-extraneous-dependencies': [
        'error',
        { devDependencies: true, packageDir: [import.meta.dirname, ...['filter', 'storage', 'core', 'ui'].map((p) => `${import.meta.dirname}/packages/${p}`), `${import.meta.dirname}/apps/app`] },
      ],
    },
  },
  {
    files: ['packages/core/**', 'packages/filter/**'],
    rules: { 'no-restricted-imports': ['error', PLATFORM_IMPORTS] },
  },
);
