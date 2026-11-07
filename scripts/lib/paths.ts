/**
 * What kind of file a repo path is, for every script that decides by path (docs/owners.md:
 * script helpers live in scripts/lib). Paths are relative to the repo root, with forward slashes.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fg from 'fast-glob';
import picomatch from 'picomatch';

/** The repository's root, which every script reads and runs from (R-170). */
export const REPO_ROOT = resolve(import.meta.dirname, '../..');

/** A file's repo path and its text. */
export interface SourceFile {
  path: string;
  content: string;
}

/** These repo paths under `repo`, with their text (R-170). */
export const readPaths = (repo: string, paths: readonly string[]): SourceFile[] => paths.map((path) => ({ path, content: readFileSync(join(repo, path), 'utf8') }));

/** The files matching `globs` under `repo`, sorted by path, with their text (R-170). */
export const readSources = (repo: string, globs: string[]): SourceFile[] => readPaths(repo, fg.sync(globs, { cwd: repo, ignore: ['**/node_modules/**'] }).sort());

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
export const E2E_SPEC_GLOB = `${E2E_DIR}/**/*.spec.ts`;
export const E2E_HELPER_GLOB = `${E2E_DIR}/support/**/*.ts`;
/** Every module of the end-to-end tests: the specs, the helpers, and the rest under tests/e2e/. */
const E2E_CODE = `${E2E_DIR}/**/*.ts`;
/**
 * The end-to-end specs and code as the checks see them, the perf folder's browser specs among them (ADR 178): one list
 * for the signatures and ESLint (R-325: ADR 178 moved them and only ESLint followed). The test chooser keeps E2E_SPEC_GLOB:
 * the perf specs run alone, never chosen.
 */
export const E2E_SPEC_GLOBS = [E2E_SPEC_GLOB, PERF_BROWSER_GLOB];
export const E2E_CODE_GLOBS = [E2E_CODE, PERF_BROWSER_GLOB];
const inE2eSpecs = picomatch(E2E_SPEC_GLOB);
export const isE2eSpec = (path: string): boolean => inE2eSpecs(path);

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
  '^' + glob.split('**/').map((part) => part.replace(/[.+^$(){}|[\]\\]/g, '\\$&').replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*')).join('(?:|.*/)') + '$';

/** `TEST_CODE` as one regular expression, for tools that take regexes (dependency-cruiser's `pathNot`). */
export const TEST_CODE_PATTERN = TEST_CODE.map(flatRegex).join('|');

/** Test code (ADR 123): a test file, a story, or a test helper. Never product code. */
export const isTestCode = (path: string): boolean => isTestFile(path) || picomatch.isMatch(path, [...STORIES, ...TEST_SUPPORT]);

/**
 * Product code: what the spec-before-code rule and the review gate watch (ADR 046, Q21). Every file of
 * a package's or app's source, whatever its kind (the filter grammar and its generated parser are
 * product code), an app's page, and the Tauri shell's code and config (they carry security behaviour).
 * Scripts are tooling with their own tests, not product code.
 */
export function isCode(path: string): boolean {
  if (isTestCode(path)) return false;
  if (/^(packages|apps)\/[^/]+\/src\/./.test(path)) return true;
  if (/^packages\/ui\/tokens\.css$/.test(path)) return true;
  if (/^apps\/[^/]+\/index\.html$/.test(path)) return true;
  return /^apps\/[^/]+\/src-tauri\/(src\/.+|tauri\.conf\.json|capabilities\/.+)$/.test(path);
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
export const specTestPaths = (cwd: string): string[] => fg.sync(TEST_GLOBS, { cwd, ignore: ['**/node_modules/**', ...BY_HAND_TESTS] }).sort();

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
 * What a path is, for deciding which end-to-end tests it can affect (ADR 048, decision 4):
 * - `docs`, `spec`: documentation (`docs/spec/` holds the rules);
 * - `e2e-test`: an end-to-end spec file; `visual-test`: the snapshot tests and their images;
 * - `e2e-helper`: an end-to-end helper module (`tests/e2e/support/`): the specs that load it run (ADR 058);
 * - `shared`: ground every end-to-end test stands on (dependencies, configs, other files under
 *   `tests/e2e/`, fixtures, the storage schema, any CSS): everything runs;
 * - `app`: code the web app runs; `story`: a story, seen only by the snapshots;
 * - `unit-test`: unit, integration, perf and chaos tests; `tooling`: scripts, hooks, CI, repo docs, the chaos test's config;
 * - `not-in-e2e`: product code the web app's end-to-end tests never load (the Tauri shell, other apps);
 * - `unknown`: nothing above, so everything runs.
 */
export type PathKind = 'docs' | 'spec' | 'e2e-test' | 'e2e-helper' | 'visual-test' | 'shared' | 'app' | 'story' | 'unit-test' | 'tooling' | 'not-in-e2e' | 'unknown';

/** First match wins. */
const KINDS: readonly [RegExp, PathKind][] = [
  [/^docs\/spec\//, 'spec'],
  [/^docs\//, 'docs'],
  [picomatch.makeRe(E2E_SPEC_GLOB), 'e2e-test'],
  [picomatch.makeRe(E2E_HELPER_GLOB), 'e2e-helper'],
  [/^tests\/e2e\//, 'shared'],
  // The seed datasets and the shared fixture data: every end-to-end test runs on them (ADR 050).
  [/^packages\/core\/src\/seed\/|^packages\/filter\/src\/testing\.ts$/, 'shared'],
  // The snapshot tests, their images and their config: a change runs the snapshots (ADR 078: its output folder).
  [/^tests\/visual\/|^playwright\.visual\.config\.ts$/, 'visual-test'],
  // The chaos tests (ADR 156) too: no end-to-end test loads them, and the browser one runs by hand; the browser
  // benchmark and its config (ADR 178), which only `perf:browser` runs.
  [/^tests\/(integration|perf|sync|setup|chaos)\/|\.test\.ts$|^playwright\.(perf|sweep)\.config\.ts$/, 'unit-test'],
  [/\.story\.vue$|^packages\/ui\/src\/stories\/|^packages\/ui\/histoire\.config\.ts$/, 'story'],
  // Sources of generated files, and snapshots a unit test compares: judged by what they generate or by their test.
  [/^packages\/filter\/src\/grammar\.peggy$|^packages\/storage\/src\/schema\.snapshot\.json$/, 'tooling'],
  [/(^|\/)package(-lock)?\.json$|(^|\/)tsconfig[^/]*\.json$|^playwright\.config\.ts$|^\.(nvmrc|node-version|npmrc)$/, 'shared'],
  [/^apps\/app\/(vite\.config\.ts|index\.html|public\/.+)$|^packages\/storage\/src\/(schema|evolu\/schema)\.ts$|\.css$/, 'shared'],
  [/^(apps\/app|packages\/[^/]+)\/src\/.+\.(ts|vue|js)$/, 'app'],
  [/^apps\/app\/src-tauri\/|^apps\/app\/icon\/|^apps\/(?!app\/)|^infra\//, 'not-in-e2e'], // icon/: the icon's sources; the app loads the PNGs in public/
  [/^(scripts|\.github|\.claude)\/|^[^/]+\.(js|cjs|mjs|jsonc|yml|md)$|^[^/]+\.config\.d\.ts$|^vitest\.config\.ts$|^playwright\.chaos\.config\.ts$|^\.git(ignore|message)$|(^|\/)LICENSE$/, 'tooling'],
];

export function pathKind(path: string): PathKind {
  return KINDS.find(([re]) => re.test(path))?.[1] ?? 'unknown';
}

/**
 * [ADR 048] The packages a story can import: the dependency rule `ui-allowed-deps` lets ui use only
 * core and filter, and `packages-never-import-apps` keeps apps out (a test checks the two agree).
 */
export const STORY_PACKAGES = ['ui', 'core', 'filter'] as const;
const STORY_REACH = new RegExp(`^packages/(${STORY_PACKAGES.join('|')})/`);

/** Whether a change to this path can change what a snapshot shows (ADR 048, decision 5). */
export function storiesCanSee(path: string): boolean {
  const kind = pathKind(path);
  if (kind === 'story' || kind === 'visual-test') return true;
  return STORY_REACH.test(path) && kind !== 'unit-test' && kind !== 'tooling';
}

/**
 * [ADR 048, Q23] Whether a change is only documentation, and whether `docs/spec` is in it (a unit
 * test reads it): `'spec'`, `'docs'`, or null when anything else changed (or nothing did).
 */
export function docsOnly(paths: readonly string[]): 'docs' | 'spec' | null {
  const kinds = paths.map(pathKind);
  if (kinds.length === 0 || !kinds.every((k) => k === 'docs' || k === 'spec')) return null;
  return kinds.includes('spec') ? 'spec' : 'docs';
}
