/**
 * What kind of file a repo path is, for every script that decides by path (docs/architecture.md §1:
 * script helpers live in scripts/lib). Paths are relative to the repo root, with forward slashes.
 */

/** Any test file: unit tests, end-to-end specs, and everything under tests/. */
export function isTestFile(path: string): boolean {
  return /\.(test|spec)\.ts$/.test(path) || path.startsWith('tests/');
}

/**
 * Product code: what the spec-before-code rule watches (ADR 046, Q21). The source of every package
 * and app, an app's page, and the Tauri shell's code and config (they carry security behaviour).
 * Scripts are tooling with their own tests, not product code.
 */
export function isCode(path: string): boolean {
  if (isTestFile(path) || /\.story\.vue$/.test(path) || /\/stories\//.test(path)) return false;
  if (/^(packages|apps)\/[^/]+\/src\/.+\.(ts|vue|css)$/.test(path)) return true;
  if (/^packages\/ui\/tokens\.css$/.test(path)) return true;
  if (/^apps\/[^/]+\/index\.html$/.test(path)) return true;
  return /^apps\/[^/]+\/src-tauri\/(src\/.+|tauri\.conf\.json|capabilities\/.+)$/.test(path);
}

/** Where tests live: what counts as a test for spec IDs (spec-check, arch:check). */
export const TEST_GLOBS = ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts', 'tests/**/*.{test,spec}.ts'];

/** Only documentation: nothing under it is code or a test. */
export function isDocs(path: string): boolean {
  return path.startsWith('docs/');
}
