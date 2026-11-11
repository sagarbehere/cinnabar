import { readFileSync } from 'node:fs';
import { matchesGlob, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fg from 'fast-glob';
import picomatch from 'picomatch';
import { signaturesFor } from '../arch/scan';
import { SIGNATURES } from '../arch/signatures';
import { git } from './git';
import { fullRunOutputs } from '../test-impact/paths';
import { docsOnly, E2E_CODE_GLOBS, E2E_SPEC_GLOBS, isE2eSpec, REPO_ROOT, isSpecTest, PACKAGE_TESTS, specTestPaths, isCode, isTestCode, isTestFile, pathKind, TEST_CODE, TEST_CODE_PATTERN, STORY_PACKAGES, storiesCanSee, TEST_GLOBS, UNIT_TEST_GLOBS, type PathKind } from './paths';

describe('path kinds (ADR 046)', () => {
  it('product code: packages, apps, tokens, the app page and the Tauri shell', () => {
    for (const p of ['packages/core/src/tasks.ts', 'packages/ui/src/components/Toast.vue', 'packages/ui/tokens.css', 'apps/app/src/store.ts', 'apps/app/index.html', 'apps/app/src-tauri/tauri.conf.json', 'apps/app/src-tauri/src/main.rs',
      // Every file of a package's or app's source, whatever its kind: the filter grammar and its generated parser too (found 2026-10-16).
      'packages/filter/src/grammar.peggy', 'packages/filter/src/generated/parser.js', 'packages/storage/src/schema.snapshot.json',
      // The seed runs in the app's dev build (ADR 123, Q58 (c)).
      'packages/core/src/seed/build.ts']) {
      expect(isCode(p), p).toBe(true);
    }
  });

  it('not product code: tests, stories, scripts, docs, generated build output', () => {
    for (const p of ['packages/core/src/tasks.test.ts', 'packages/ui/src/stories/Toast.story.vue', 'scripts/verify-fast.ts', 'tests/e2e/inbox.spec.ts', 'docs/spec/ui.md', 'apps/app/src-tauri/target/debug/x']) {
      expect(isCode(p), p).toBe(false);
    }
    expect(isTestFile('tests/fixtures/dataset.ts')).toBe(true);
  });

  it('test helpers are test code to every tool, the seed product code to every tool (ADR 123, R-99)', () => {
    const helpers = ['packages/core/src/testing.ts', 'packages/filter/src/testing.ts', 'packages/filter/src/arbitraries.ts', 'apps/app/src/state/testing.ts'];
    const seed = 'packages/core/src/seed/fixture.ts';
    const includesTests = SIGNATURES.filter((x) => x.includeTests).map((x) => x.id);
    for (const p of helpers) {
      expect(isTestCode(p) && !isCode(p), p).toBe(true); // the spec rule and the review gate
      expect(picomatch.isMatch(p, TEST_CODE), p).toBe(true); // the signatures and the structural ESLint pass (eslint.arch.config.js imports TEST_CODE)
      expect(signaturesFor(p, SIGNATURES).every((x) => includesTests.includes(x.id)), p).toBe(true);
    }
    expect(isCode(seed)).toBe(true);
    expect(isTestCode(seed)).toBe(false);
    expect(picomatch.isMatch(seed, TEST_CODE)).toBe(false);
    expect(new RegExp(TEST_CODE_PATTERN).test(seed)).toBe(false); // the cruiser's form of the list
    for (const p of helpers) expect(new RegExp(TEST_CODE_PATTERN).test(p), p).toBe(true);
  });

  it('no tool’s config writes the test-code list out again: each reads TEST_CODE (review F1 of 51ef624)', () => {
    for (const config of ['eslint.config.js', 'eslint.arch.config.js', '.dependency-cruiser.cjs', '.dependency-cruiser.arch.mjs']) {
      const code = readFileSync(join(REPO_ROOT, config), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|comment:)/.test(l)).join('\n');
      expect(code, config).not.toMatch(/testing\\{0,2}\.ts|arbitraries|\.story\\{0,2}\.vue|'\*\*\/stories|\.spec\.ts'|'tests\/\*\*/); // TEST_FILES too (R-224)
    }
  });

  it('R-325: the perf folder’s browser specs are end-to-end specs and code for the signatures and ESLint alike', () => {
    for (const spec of ['tests/perf/sweep.spec.ts', 'tests/perf/browser.spec.ts']) {
      expect(picomatch(E2E_SPEC_GLOBS)(spec), spec).toBe(true);
      expect(picomatch(E2E_CODE_GLOBS)(spec), spec).toBe(true);
      expect(isE2eSpec(spec), `${spec}: never chosen to run beside the others`).toBe(false);
    }
    const eslint = readFileSync(join(REPO_ROOT, 'eslint.arch.config.js'), 'utf8');
    expect(eslint).toMatch(/files: E2E_CODE_GLOBS/);
  });

  it('no signature’s scope, script or integration or sync test writes a path class out again: each builds from paths.ts (R-167, R-199)', () => {
    const uncommented = (text: string) => text.split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l));
    // A scope names test code, stories or end-to-end specs only through TEST_CODE, TEST_FILES, STORIES, E2E_SPEC_GLOB, E2E_HELPER_GLOB.
    // Every file that holds signatures (review F1 of 0dbbca8: the ones over test code moved to their own file), each read.
    const scopesOf = (f: string) => uncommented(readFileSync(join(REPO_ROOT, f), 'utf8')).filter((l) => /\bscope:/.test(l));
    const signatureFiles = fg.sync('scripts/arch/*.ts', { cwd: REPO_ROOT, ignore: ['**/*.test.ts'] }).filter((f) => /: Signature\[\] = \[/.test(readFileSync(join(REPO_ROOT, f), 'utf8')));
    expect(signatureFiles.sort()).toEqual(['scripts/arch/command-signatures.ts', 'scripts/arch/date-signatures.ts', 'scripts/arch/signatures.ts', 'scripts/arch/test-signatures.ts']);
    for (const f of signatureFiles) expect(scopesOf(f).length, f).toBeGreaterThan(5);
    const scopes = signatureFiles.flatMap(scopesOf);
    for (const l of scopes) expect(l.replace(/^.*?\bscope:/, '').replace(/\ballowed:.*$/, '')).not.toMatch(/\.test\.ts|testing\.ts|arbitraries|stories|tests\/e2e|'tests\/\*\*/); // TESTS_TS too (R-224)
    // A script or a test of the integration or sync tiers tells test code, specs and the e2e folder through paths.ts, not
    // by suffix or a written folder (fixture.test.ts's walk, operations.test.ts's filter, e2e-only.ts's folder did).
    const byHand = /endsWith\('(\.test\.ts|\.spec\.ts|\/testing\.ts)'\)|includes\('\/(seed|testing)\/?'\)|['`]tests\/e2e\/?['`]/;
    const files = fg.sync(['scripts/**/*.{ts,mjs}', 'tests/integration/*.test.ts', 'tests/sync/*.test.ts', ...PACKAGE_TESTS], { cwd: REPO_ROOT, ignore: ['scripts/**/*.test.ts', 'scripts/lib/paths.ts'] });
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) expect(uncommented(readFileSync(join(REPO_ROOT, f), 'utf8')).join('\n'), f).not.toMatch(byHand);
  });

});

describe('what end-to-end tests a path can affect (ADR 048, decisions 4 and 5)', () => {
  it('sorts paths into kinds', () => {
    const cases: [string, PathKind][] = [
      ['docs/progress.md', 'docs'], ['docs/spec/ui.md', 'spec'], ['docs/generated/fields.md', 'docs'],
      ['tests/e2e/inbox.spec.ts', 'e2e-test'], ['tests/e2e/support/keys.ts', 'e2e-helper'], ['tests/e2e/support.ts', 'shared'], ['tests/e2e/helpers/keys.ts', 'shared'],
      ['tests/visual/stories.spec.ts', 'visual-test'], ['packages/core/src/seed/fixture.ts', 'shared'], ['packages/filter/src/testing.ts', 'shared'],
      ['tests/integration/fixture.test.ts', 'unit-test'], ['packages/core/src/tasks.test.ts', 'unit-test'], ['tests/perf/measure.ts', 'unit-test'], ['tests/sync/harness.ts', 'unit-test'], ['tests/setup/close-evolu.ts', 'unit-test'],
      ['tests/chaos/replicas.test.ts', 'unit-test'], ['tests/chaos/browsers.spec.ts', 'unit-test'], ['tests/chaos/support.ts', 'unit-test'], // ADR 156: by hand or with test:evolu, never chosen as end-to-end
      ['tests/perf/browser.spec.ts', 'unit-test'], ['playwright.perf.config.ts', 'unit-test'], ['playwright.sweep.config.ts', 'unit-test'], ['tests/perf/sweep.spec.ts', 'unit-test'], // ADR 178, ADR 186: only perf:browser and perf:sweep run them, never chosen as end-to-end
      ['packages/ui/src/stories/Toast.story.vue', 'story'], ['packages/ui/src/components/X.story.vue', 'story'], ['packages/ui/histoire.config.ts', 'story'],
      ['package.json', 'shared'], ['package-lock.json', 'shared'], ['packages/core/package.json', 'shared'], ['playwright.config.ts', 'shared'],
      ['apps/app/vite.config.ts', 'shared'], ['apps/app/index.html', 'shared'], ['apps/app/public/icon.svg', 'shared'], ['tsconfig.base.json', 'shared'],
      ['packages/ui/tokens.css', 'shared'], ['packages/ui/src/styles/app.css', 'shared'], ['packages/storage/src/schema.ts', 'shared'], ['.nvmrc', 'shared'],
      ['apps/app/src/store.ts', 'app'], ['packages/ui/src/components/Toast.vue', 'app'], ['packages/filter/src/generated/parser.js', 'app'],
      ['apps/app/src-tauri/tauri.conf.json', 'not-in-e2e'], ['apps/agent/src/main.ts', 'not-in-e2e'], ['infra/relay/x', 'not-in-e2e'],
      ['scripts/verify-fast.ts', 'tooling'], ['.github/workflows/ci.yml', 'tooling'], ['lefthook.yml', 'tooling'], ['CLAUDE.md', 'tooling'], ['playwright.chaos.config.ts', 'tooling'],
      ['packages/filter/src/grammar.peggy', 'tooling'], ['packages/storage/src/schema.snapshot.json', 'tooling'],
      ['somewhere/new.thing', 'unknown'], ['apps/app/src/data.bin', 'unknown'],
    ];
    for (const [p, kind] of cases) expect(pathKind(p), p).toBe(kind);
  });

  it('every TypeScript file under tests/ is in a project npm run typecheck checks (ADR 097)', () => {
    const include = ['tsconfig.e2e.json', 'tsconfig.tests.json'].flatMap((f) => (JSON.parse(readFileSync(join(REPO_ROOT, f), 'utf8')) as { include: string[] }).include);
    const files = git(['ls-files', '--cached', '--others', '--exclude-standard', 'tests'], { cwd: REPO_ROOT }).split('\n').filter((p) => p.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((p) => !include.some((glob) => matchesGlob(p, glob)))).toEqual([]);
  });

  it('every file in the repo has a known kind, so only new kinds of file run everything', () => {
    // Untracked files too (the owner, 2026-10-02): a new file shows up before its commit, not after it.
    const unknown = git(['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: REPO_ROOT }).split('\n').filter(Boolean).filter((p) => pathKind(p) === 'unknown');
    expect(unknown).toEqual([]);
  });

  it('git ignores everything a full run writes into its checkout, so the guard above never reads it (ADR 078 traces, 2026-10-12)', () => {
    const o = fullRunOutputs('2c2d8bf0123');
    for (const p of [o.log, o.stepLog('test:evolu'), o.e2eJson, o.visualJson, `${o.traces}/2c2d8bf/webkit-trash.spec.ts-41.zip`]) {
      expect(git(['check-ignore', '--no-index', p], { allowFail: true }), p).toBe(p);
    }
  });

  it('the stories can see ui, core and filter: the same list as the dependency rule ui-allowed-deps', () => {
    expect(storiesCanSee('packages/core/src/commands/defaults.ts')).toBe(true);
    expect(storiesCanSee('packages/filter/src/fields.ts')).toBe(true);
    expect(storiesCanSee('packages/ui/tokens.css')).toBe(true);
    expect(storiesCanSee('tests/visual/stories.spec.ts')).toBe(true);
    expect(storiesCanSee('playwright.visual.config.ts')).toBe(true); // the snapshot run's own config
    expect(pathKind('playwright.config.ts')).toBe('shared'); // the end-to-end config still runs everything
    expect(storiesCanSee('apps/app/src/store.ts')).toBe(false);
    expect(storiesCanSee('packages/storage/src/tasks-view.ts')).toBe(false);
    expect(storiesCanSee('packages/core/src/tasks.test.ts')).toBe(false);
    const cruiser = readFileSync(join(REPO_ROOT, '.dependency-cruiser.cjs'), 'utf8');
    const rule = /name: 'ui-allowed-deps'[\s\S]*?to: \{ path: '\^packages\/\(\?!([^)]*)\)'/.exec(cruiser);
    expect(rule?.[1]?.split('|').map((p) => p.replace(/\/$/, '')).sort()).toEqual([...STORY_PACKAGES].sort());
  });

  it('a change of only docs, and whether docs/spec is in it (ADR 048, Q23: one answer for both tiers)', () => {
    expect(docsOnly(['docs/progress.md', 'docs/adr/048-x.md'])).toBe('docs');
    expect(docsOnly(['docs/progress.md', 'docs/spec/ui.md'])).toBe('spec');
    expect(docsOnly(['docs/progress.md', 'scripts/x.ts'])).toBe(null);
    expect(docsOnly([])).toBe(null);
  });
});

const REPO = REPO_ROOT;

describe('test globs (R-41)', () => {
  it('a test run only by hand counts for no spec ID; one a run checks does (R-201)', () => {
    expect([isSpecTest('tests/chaos/browsers.spec.ts'), isSpecTest('tests/chaos/replicas.test.ts'), isSpecTest('tests/e2e/sync-status.spec.ts'), isSpecTest('scripts/lib/paths.test.ts')]).toEqual([false, true, true, false]);
    const listed = specTestPaths(REPO);
    expect([listed.includes('tests/chaos/browsers.spec.ts'), listed.includes('tests/e2e/sync-status.spec.ts')]).toEqual([false, true]);
    expect(listed.every(isSpecTest)).toBe(true);
  });

  it('Vitest runs every unit test that spec IDs count, so none is linked but never run', () => {
    const unitPatterns = TEST_GLOBS.flatMap((g) => (g.endsWith('.{test,spec}.ts') ? [g.replace('.{test,spec}.ts', '.test.ts')] : g.endsWith('.test.ts') ? [g] : []));
    for (const g of unitPatterns) expect(UNIT_TEST_GLOBS, g).toContain(g);
  });
});
