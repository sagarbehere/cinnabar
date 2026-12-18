/**
 * What kind of file a repo path is, for every script that decides by path (docs/owners.md:
 * script helpers live in scripts/lib). Paths are relative to the repo root, with forward slashes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import fg from 'fast-glob';
import picomatch from 'picomatch';

import { DOWNLOAD_MAKER, DOWNLOAD_READS, REPO_ROOT } from './download-files.ts';
import { importsOf } from './imports.ts';

export { REPO_ROOT };

/** A file's repo path and its text. */
export interface SourceFile {
  path: string;
  content: string;
}

/** These repo paths under `repo`, with their text (R-170). */
export const readPaths = (repo: string, paths: readonly string[]): SourceFile[] =>
  paths.map((path) => ({ path, content: readFileSync(join(repo, path), 'utf8') }));

/** The files matching `globs` under `repo`, sorted by path, with their text (R-170). */
export const readSources = (repo: string, globs: string[]): SourceFile[] =>
  readPaths(repo, fg.sync(globs, { cwd: repo, ignore: ['**/node_modules/**'] }).sort());

/** Everything under `tests/`: the folder, for a config that treats it as one (Node's globals, R-224). */
export const TESTS_DIR = 'tests/**';

/** Any test file: unit tests, end-to-end specs, and everything under tests/. */
export const TEST_FILES = ['**/*.{test,spec}.ts', TESTS_DIR];

/** Every TypeScript file under `tests/` (the integration, sync, chaos, end-to-end and visual tiers and their support), for the checks that read them (R-224). */
export const TESTS_TS = 'tests/**/*.ts';
const inTestFiles = picomatch(TEST_FILES, { dot: true });
export const isTestFile = (path: string): boolean => inTestFiles(path);

/** The end-to-end tests' folder; its specs, and their helpers: one module per job, in subfolders too (ADR 058). */
export const E2E_DIR = 'tests/e2e';
/** The visual snapshots' folder, and the chaos tests' (ADR 156). */
export const VISUAL_DIR = 'tests/visual';
export const CHAOS_DIR = 'tests/chaos';
/** The performance budget's tests: Vitest's in Node, Playwright's in the browser (B-48). */
export const PERF_DIR = 'tests/perf';
/** The browser benchmark (ADR 178): end-to-end code in the perf folder. */
export const PERF_BROWSER_GLOB = `${PERF_DIR}/**/*.spec.ts`;
const E2E_SPEC_GLOB = `${E2E_DIR}/**/*.spec.ts`;
export const E2E_HELPER_GLOB = `${E2E_DIR}/support/**/*.ts`;
/** Every module of the end-to-end tests: the specs, the helpers, and the rest under tests/e2e/. */
const E2E_CODE = `${E2E_DIR}/**/*.ts`;
/**
 * The end-to-end specs and code as the checks see them, the perf folder's browser specs among them (ADR 178): one list
 * for the signatures and ESLint (R-325: ADR 178 moved them and only ESLint followed).
 */
export const E2E_SPEC_GLOBS = [E2E_SPEC_GLOB, PERF_BROWSER_GLOB];
export const E2E_CODE_GLOBS = [E2E_CODE, PERF_BROWSER_GLOB];

/** The unit tests beside a package's or an app's code. */
export const PACKAGE_TESTS = ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'];

/** Stories: Histoire's, never in the app. */
export const STORIES = ['**/*.story.vue', '**/stories/**'];

/**
 * Test helpers: modules only tests load (ADR 123, Q58 (c)). The seed (`packages/core/src/seed/`) isn't
 * one: it runs in the app's dev build, so it is product code.
 */
export const TEST_SUPPORT = ['packages/*/src/testing.ts', 'packages/*/src/arbitraries.ts', 'apps/*/src/**/testing.ts'];

/** Test code by glob, for tools that take globs (the signatures, the structural ESLint pass): test files, stories, test helpers. */
export const TEST_CODE = ['**/*.test.ts', ...STORIES, ...TEST_SUPPORT];

/**
 * A glob of the kinds these lists use (a star, a double star, a double star and a slash) as a regex
 * without nested quantifiers: dependency-cruiser refuses picomatch's as unsafe.
 */
const flatRegex = (glob: string): string =>
  '^' +
  glob
    .split('**/')
    .map((part) =>
      part
        .replace(/[.+^$(){}|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '.*')
        .replace(/\*/g, '[^/]*'),
    )
    .join('(?:|.*/)') +
  '$';

/** `TEST_CODE` as one regular expression, for tools that take regexes (dependency-cruiser's `pathNot`). */
export const TEST_CODE_PATTERN = TEST_CODE.map(flatRegex).join('|');

/** Test code (ADR 123): a test file, a story, or a test helper. Never product code. */
export const isTestCode = (path: string): boolean =>
  isTestFile(path) || picomatch.isMatch(path, [...STORIES, ...TEST_SUPPORT]);

/** Infra's code (the relay a server runs): held to the size limits and the signatures that apply everywhere (`EVERYTHING`) and to catching errors. */
export const INFRA_CODE = 'infra/**/*.{ts,mjs}';
/** The relay as `deploy:relay` copies it to a server: the folder, less what the server builds there. */
export const RELAY_DIR = 'infra/relay';
export const RELAY_COPY_EXCLUDES = ['/node', '/app', '/node_modules'] as const;
/** Of the relay's folder, what is copied but never runs: its README (for a self-hoster) and its lockfile (as the root's). */
const RELAY_NOT_CODE = ['README.md', 'package-lock.json'];

/**
 * [AGENT-42] ADR 047's amendment: the modules that make a download and what they read, outside a `src`: every module the
 * download's maker imports (its code, not its types), followed through relative imports, and the files it reads
 * (`DOWNLOAD_READS`: the install script, which root runs on Linux; the README; the licences; the project's links; the
 * launcher and the icon). The modules derived; the reads listed beside the names the modules use, every repository file
 * those modules name held to that list by a test (`paths.test.ts`). Read once.
 */
let shipped: ReadonlySet<string> | undefined;
function shippedFromOutsideSrc(): ReadonlySet<string> {
  if (shipped) return shipped;
  const found = new Set<string>(DOWNLOAD_READS);
  const todo = [DOWNLOAD_MAKER];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    if (found.has(file)) continue;
    found.add(file);
    for (const i of importsOf(file, readFileSync(join(REPO_ROOT, file), 'utf8'))) {
      if (i.typesOnly || !i.spec.startsWith('.')) continue;
      const target = relative(REPO_ROOT, resolve(REPO_ROOT, dirname(file), i.spec));
      const module = [target, `${target}.ts`].find((t) => /\.ts$/.test(t) && existsSync(join(REPO_ROOT, t)));
      if (module && !/\/src\//.test(module)) todo.push(module);
    }
  }
  return (shipped = found);
}
const inRelay = (path: string): boolean =>
  path.startsWith(`${RELAY_DIR}/`) &&
  !/\/node_modules\//.test(path) &&
  !RELAY_NOT_CODE.includes(path.slice(RELAY_DIR.length + 1));

/**
 * Product code: what the spec-before-code rule and the review gate watch (ADR 046). Every file of
 * a package's or app's source, whatever its kind (the filter grammar and its generated parser are
 * product code), an app's page, the Tauri shell (it carries security behaviour), and what ships from
 * outside a `src` (`shippedFromOutsideSrc`, the relay). Other scripts are tooling with their own tests, not product code.
 */
export function isCode(path: string): boolean {
  if (isTestCode(path)) return false;
  if (/^(packages|apps)\/[^/]+\/src\/./.test(path)) return true;
  if (/^packages\/ui\/tokens\.css$/.test(path)) return true;
  if (/^apps\/[^/]+\/index\.html$/.test(path)) return true;
  if (shippedFromOutsideSrc().has(path) || inRelay(path)) return true;
  // R-443 ADR 207 decision 8: all of the shell (Cargo.toml, build.rs, the Xcode project, Info.plist, entitlements) but its build output and generated schemas
  return /^apps\/[^/]+\/src-tauri\/(?!target\/|gen\/schemas\/)./.test(path);
}

/** Where tests live. Which of them count for spec IDs is `isSpecTest`/`specTestPaths`, the one way spec-check and arch:check read them. */
export const TEST_GLOBS = [...PACKAGE_TESTS, 'tests/**/*.{test,spec}.ts'];
/** R-201: tests run only by hand (`npm run test:chaos`'s browser spec): their spec IDs count for nothing, since no run checks them. */
const BY_HAND_TESTS = [`${CHAOS_DIR}/**/*.spec.ts`];
const inTestGlobs = picomatch(TEST_GLOBS);
const byHand = picomatch(BY_HAND_TESTS);
/** Whether a file's spec IDs count: a test (TEST_GLOBS) that a run checks (not BY_HAND_TESTS). */
export const isSpecTest = (path: string): boolean => inTestGlobs(path) && !byHand(path);
/** The test files whose spec IDs count, under `cwd`, sorted. */
export const specTestPaths = (cwd: string): string[] =>
  fg.sync(TEST_GLOBS, { cwd, ignore: ['**/node_modules/**', ...BY_HAND_TESTS] }).sort();

/** The unit tests Vitest runs (`vitest.config.ts`): every `.test.ts` of TEST_GLOBS, and the scripts' own. */
export const UNIT_TEST_GLOBS = [...PACKAGE_TESTS, 'scripts/**/*.test.ts', 'tests/**/*.test.ts'];

/** Tests of Evolu replicas, through a relay or in step (ADR 156's harness): their own project, `sync`, by where the file is (R-369). */
export const SYNC_TEST_GLOBS = ['tests/sync/**/*.test.ts'];

/**
 * How long a test of replicas may take, in the `sync` and `evolu` projects and on a slow machine: under the full run's load
 * a held relay's round once took 4.3 s to settle (change-signal.test, 2026-11-04, load average about 14), and [CMD-31]
 * opens a replica per palette command (~100, ~0.1 s each). A wait inside such a test stays under it, so it names itself.
 */
export const REPLICA_TEST_MS = 30_000;

/** The performance budget in Node ([UI-36], [UI-37]): left out of the unit tests, run alone by `npm run test:perf` in the full run (ADR 051); the browser's is PERF_BROWSER_GLOB. */
export const PERF_TEST_GLOBS = ['tests/perf/**/*.test.ts'];

/** The chaos test (ADR 156): left out of the unit tests; short in the full run (`npm run test:evolu`), long by `npm run test:chaos`. */
export const CHAOS_TEST_GLOBS = [`${CHAOS_DIR}/**/*.test.ts`];

/**
 * What a path is, for the plans that tell documentation apart (ADR 048, Q23; ADR 205): `spec` under `docs/spec/` (the
 * rules, which unit tests and `spec:check` read), `docs` elsewhere under `docs/` and in `DOCS_OUTSIDE_DOCS`, `other`
 * for everything else. (The end-to-end chooser's finer kinds went with it, ADR 205.)
 */
export type PathKind = 'docs' | 'spec' | 'other';

/**
 * Documentation that lives beside what it documents: the agent's changelog (ADR 253), prose no test or build reads, which
 * each agent release commits beside its version bump, as the app's `docs/CHANGELOG.md` is beside the app's. (The agent's
 * README is no such file: every download carries it.)
 */
const DOCS_OUTSIDE_DOCS: readonly string[] = ['apps/agent/CHANGELOG.md'];

export const pathKind = (path: string): PathKind =>
  path.startsWith('docs/spec/')
    ? 'spec'
    : path.startsWith('docs/') || DOCS_OUTSIDE_DOCS.includes(path)
      ? 'docs'
      : 'other';

/**
 * [ADR 048, Q23] Whether a change is only documentation, and whether `docs/spec` is in it (a unit
 * test reads it): `'spec'`, `'docs'`, or null when anything else changed (or nothing did).
 */
export function docsOnly(paths: readonly string[]): 'docs' | 'spec' | null {
  const kinds = paths.map(pathKind);
  if (kinds.length === 0 || !kinds.every((k) => k === 'docs' || k === 'spec')) return null;
  return kinds.includes('spec') ? 'spec' : 'docs';
}
