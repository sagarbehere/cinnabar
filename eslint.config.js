import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { importX } from 'eslint-plugin-import-x';
import globals from 'globals';
import pluginVue from 'eslint-plugin-vue';

const PLATFORM_IMPORTS = {
  patterns: [
    { group: ['vue', 'vue/*', '@vue/*'], message: 'core and filter must not import Vue.' },
    { group: ['@tauri-apps/*'], message: 'core and filter must not import Tauri.' },
    { group: ['@evolu/*'], message: 'core and filter must not import Evolu. Use the StorageAdapter interface.' },
  ],
};

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/dist-e2e/**', '**/target/**', 'spikes/**', 'docs/**', 'packages/*/src/generated/*.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] }, globals: globals.browser },
    rules: {
      // Formatting is left to the author; these fight concise templates.
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/multi-word-component-names': 'off',
      'vue/html-indent': 'off',
      'vue/attributes-order': 'off',
    },
  },
  {
    plugins: { 'import-x': importX },
    rules: {
      'import-x/no-extraneous-dependencies': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['*.{js,cjs}', 'scripts/**', 'tests/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests and test support may use the root devDependencies (vitest, fast-check, better-sqlite3).
    files: ['**/*.test.ts', '**/*.spec.ts', '**/*.story.vue', '**/stories/**', 'packages/*/src/testing.ts', 'packages/*/src/arbitraries.ts', 'tests/**', 'scripts/**', '**/vite.config.ts', '**/histoire.config.ts', '**/playwright.config.ts'],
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
