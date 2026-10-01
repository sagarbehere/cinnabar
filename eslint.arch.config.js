/**
 * The structural lint rules (ADR 046), checked by `npm run arch:check` against its baseline
 * (scripts/arch/baseline.json), on top of everything in eslint.config.js. Size limits count lines of
 * code (no blank lines or comments). An exception needs a reason: `// eslint-disable-next-line <rule> -- <why>`.
 */
import tseslint from 'typescript-eslint';
import base from './eslint.config.js';

const PRODUCT = ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'];
const NOT_TESTS = ['**/*.test.ts', '**/*.story.vue', '**/stories/**', 'packages/*/src/testing.ts', 'packages/*/src/arbitraries.ts'];

export default tseslint.config(
  ...base,
  {
    files: [...PRODUCT, 'scripts/**/*.ts'],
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
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname, extraFileExtensions: ['.vue'] } },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  },
  {
    files: ['scripts/**/*.ts'],
    ignores: NOT_TESTS,
    languageOptions: { parserOptions: { project: './tsconfig.scripts.json', tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false, ignoreIIFE: false }] },
  },
);
