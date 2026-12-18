import { brokenLines } from '../arch/broken-lines';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { build } from 'esbuild';
import { codeOf } from './comments';
import {
  AGENT_DIR,
  AGENT_LAUNCHER_SOURCE,
  AGENT_SHIPPED,
  DOWNLOAD_MAKER,
  DOWNLOAD_READS,
  PROJECT_LICENCES,
} from './download-files';
import { matchesGlob, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fg from 'fast-glob';
import picomatch from 'picomatch';
import { signaturesFor } from '../arch/scan';
import { SIGNATURES } from '../arch/signatures';
import { git } from './git';
import { DOWNLOAD_LAYOUT } from '../../apps/agent/src/install/layout';
import { fullRunOutputs } from '../test-impact/paths';
import {
  docsOnly,
  E2E_CODE_GLOBS,
  E2E_SPEC_GLOBS,
  REPO_ROOT,
  isSpecTest,
  PACKAGE_TESTS,
  specTestPaths,
  isCode,
  isTestCode,
  RELAY_COPY_EXCLUDES,
  RELAY_DIR,
  isTestFile,
  pathKind,
  TEST_CODE,
  TEST_CODE_PATTERN,
  TEST_GLOBS,
  UNIT_TEST_GLOBS,
  type PathKind,
} from './paths';

/** Each `scope:` value of a signatures file's lines: a list the formatter broke over lines read whole (`brokenLines`). */
function scopeValues(lines: readonly string[]): string[] {
  const pieces = brokenLines(lines);
  return lines.flatMap((line, i) =>
    /\bscope:/.test(line) ? [pieces.find((b) => b.start === i && b.end > i)?.text ?? line] : [],
  );
}

/** The repository files a module's code names in a plain string: each written whole, existing, outside a source folder. */
const namedFiles = (code: string): string[] =>
  [...code.matchAll(/['"`]([\w@-][\w.@-]*(?:\/[\w.@-]+)*\.[\w]+)['"`]/g)]
    .map((m) => m[1] as string)
    .filter((f) => !f.includes('/src/') && existsSync(join(REPO_ROOT, f)) && statSync(join(REPO_ROOT, f)).isFile());

/** Files a download's modules read that ship nothing of themselves into it, each with why. */
const READS_THAT_SHIP_NOTHING: Record<string, string> = {
  'package-lock.json':
    'the app’s list of npm packages (`shippedPackages`); a download’s packages are read from what is installed',
  'apps/app/src-tauri/Cargo.toml': 'the shell’s crates, for the app’s list (`shippedPackages`); product code already',
  'package.json': 'each installed package’s own manifest (`installedPackage`), not the repository’s',
  'packages/storage/package.json':
    'where npm put Evolu’s SQLite, resolved from storage; the SQLite it finds is what ships',
};

describe('path kinds (ADR 046)', () => {
  it('product code: packages, apps, tokens, the app page and the Tauri shell', () => {
    for (const p of [
      'packages/core/src/tasks.ts',
      'packages/ui/src/components/Toast.vue',
      'packages/ui/tokens.css',
      'apps/app/src/store.ts',
      'apps/app/index.html',
      'apps/app/src-tauri/tauri.conf.json',
      'apps/app/src-tauri/src/main.rs',
      'apps/app/src-tauri/Cargo.toml',
      'apps/app/src-tauri/build.rs',
      'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist',
      'apps/app/src-tauri/gen/apple/cinnabar_iOS/cinnabar_iOS.entitlements',
      'apps/app/src-tauri/tauri.ios.conf.json',
      // Every file of a package's or app's source, whatever its kind: the filter grammar and its generated parser too (found 2026-10-16).
      'packages/filter/src/grammar.peggy',
      'packages/filter/src/generated/parser.js',
      'packages/storage/src/schema.snapshot.json',
      // The seed runs in the app's dev build (ADR 123, Q58 (c)).
      'packages/core/src/seed/build.ts',
    ]) {
      expect(isCode(p), p).toBe(true);
    }
  });

  it('not product code: tests, stories, scripts, docs, generated build output', () => {
    for (const p of [
      'packages/core/src/tasks.test.ts',
      'packages/ui/src/stories/Toast.story.vue',
      'scripts/verify-fast.ts',
      'tests/e2e/inbox.spec.ts',
      'docs/spec/ui.md',
      'apps/app/src-tauri/target/debug/x',
      'apps/app/src-tauri/gen/schemas/desktop-schema.json',
    ]) {
      expect(isCode(p), p).toBe(false);
    }
    expect(isTestFile('tests/fixtures/dataset.ts')).toBe(true);
  });

  it('product code: what ships from outside a src, the download’s files, the relay and the packaging, but not their docs', () => {
    const cases: [string, boolean][] = [
      ['apps/agent/install.sh', true], // root runs it on Linux
      ['apps/agent/README.md', true], // every download carries it
      ['LICENSE', true],
      ['LICENSE-APP-STORE-EXCEPTION.md', true],
      ['scripts/lib/agent-package.ts', true],
      ['scripts/lib/node-pin.ts', true],
      ['infra/relay/relay.ts', true],
      ['infra/relay/install.sh', true],
      ['infra/relay/cinnabar-relay.service', true],
      ['infra/relay/package.json', true],
      ['infra/relay/README.md', false],
      ['infra/relay/package-lock.json', false],
      ['infra/relay/node_modules/@evolu/nodejs/dist/index.js', false],
      ['infra/web/README.md', false],
      ['apps/agent/CHANGELOG.md', false],
      ['apps/agent/package.json', false], // its bundle is built from src, which is product code
      ['scripts/lib/agent-package.test.ts', false],
      ['scripts/lib/release.ts', false], // publishing, apart from the signing a download needs (mac-signing.ts)
      ['scripts/lib/deploy-web.ts', false],
      ['scripts/lib/paths.ts', false],
      ['scripts/lib/mac-signing.ts', true],
      ['scripts/lib/licences.ts', true],
      ['scripts/lib/build-info.ts', true],
      ['scripts/lib/tauri-config.ts', true],
      ['project-links.json', true],
    ];
    expect(cases.filter(([p, code]) => isCode(p) !== code)).toEqual([]);
  });

  it('[AGENT-42] every module the download’s maker bundles, as esbuild finds it, and every file it reads, is product code', async () => {
    const built = await build({
      entryPoints: [join(REPO_ROOT, DOWNLOAD_MAKER)],
      bundle: true,
      write: false,
      metafile: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      logLevel: 'silent',
    });
    const modules = Object.keys(built.metafile.inputs).filter((p) => !p.includes('node_modules'));
    expect(modules).toContain('scripts/lib/licences.ts');
    expect(modules.filter((p) => !isCode(p))).toEqual([]);
    for (const read of DOWNLOAD_READS)
      expect([read, existsSync(join(REPO_ROOT, read)) && isCode(read)]).toEqual([read, true]);
  });

  it('[AGENT-42] every repository file a module outside a src that makes a download names is one of its reads, or ships nothing', async () => {
    const built = await build({
      entryPoints: [join(REPO_ROOT, DOWNLOAD_MAKER)],
      bundle: true,
      write: false,
      metafile: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      logLevel: 'silent',
    });
    // download-files.ts is the reads' own list, its names relative to the folders it pairs them with
    const outsideSrc = Object.keys(built.metafile.inputs).filter(
      (p) => !p.includes('node_modules') && !p.includes('/src/') && p !== 'scripts/lib/download-files.ts',
    );
    const named = outsideSrc.flatMap((m) =>
      namedFiles(codeOf(m, readFileSync(join(REPO_ROOT, m), 'utf8'))).map((file) => ({ m, file })),
    );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter(({ file }) => !DOWNLOAD_READS.includes(file) && !(file in READS_THAT_SHIP_NOTHING))).toEqual(
      [],
    );
    expect(namedFiles("const lock = join(REPO_ROOT, 'package-lock.json'); const at = `${dir}/x.ts`;")).toEqual([
      'package-lock.json',
    ]);
  });

  it('every file a download copies from the repository, and every file the relay deploy copies but its docs, is product code', () => {
    expect([...AGENT_SHIPPED]).toEqual([DOWNLOAD_LAYOUT.installScript, DOWNLOAD_LAYOUT.readme]);
    // the Mac service app's launcher too, compiled into every Mac download
    const shipped = [...AGENT_SHIPPED.map((f) => `${AGENT_DIR}/${f}`), AGENT_LAUNCHER_SOURCE, ...PROJECT_LICENCES];
    const relay = fg.sync(`${RELAY_DIR}/**`, {
      cwd: REPO_ROOT,
      dot: true,
      ignore: RELAY_COPY_EXCLUDES.map((e) => `${RELAY_DIR}${e}/**`),
    });
    expect(relay.length).toBeGreaterThan(5);
    expect([...shipped, ...relay].filter((p) => !isCode(p)).sort()).toEqual([
      `${RELAY_DIR}/README.md`,
      `${RELAY_DIR}/package-lock.json`,
    ]);
  });

  it('test helpers are test code to every tool, the seed product code to every tool (ADR 123, R-99)', () => {
    const helpers = [
      'packages/core/src/testing.ts',
      'packages/filter/src/testing.ts',
      'packages/filter/src/arbitraries.ts',
      'apps/app/src/state/testing.ts',
    ];
    const seed = 'packages/core/src/seed/fixture.ts';
    const includesTests = SIGNATURES.filter((x) => x.includeTests).map((x) => x.id);
    for (const p of helpers) {
      expect(isTestCode(p) && !isCode(p), p).toBe(true); // the spec rule and the review gate
      expect(picomatch.isMatch(p, TEST_CODE), p).toBe(true); // the signatures and the structural ESLint pass (eslint.arch.config.js imports TEST_CODE)
      expect(
        signaturesFor(p, SIGNATURES).every((x) => includesTests.includes(x.id)),
        p,
      ).toBe(true);
    }
    expect(isCode(seed)).toBe(true);
    expect(isTestCode(seed)).toBe(false);
    expect(picomatch.isMatch(seed, TEST_CODE)).toBe(false);
    expect(new RegExp(TEST_CODE_PATTERN).test(seed)).toBe(false); // the cruiser's form of the list
    for (const p of helpers) expect(new RegExp(TEST_CODE_PATTERN).test(p), p).toBe(true);
  });

  it('no tool’s config writes the test-code list out again: each reads TEST_CODE (review F1 of 51ef624)', () => {
    for (const config of [
      'eslint.config.js',
      'eslint.arch.config.js',
      '.dependency-cruiser.cjs',
      '.dependency-cruiser.arch.mjs',
    ]) {
      // Without its comments and dependency-cruiser's `comment:` texts, which the formatter may put on the line after.
      const code = readFileSync(join(REPO_ROOT, config), 'utf8')
        .replace(/\bcomment:\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g, "comment: ''")
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\*)/.test(l))
        .join('\n');
      expect(code, config).not.toMatch(
        /testing\\{0,2}\.ts|arbitraries|\.story\\{0,2}\.vue|'\*\*\/stories|\.spec\.ts'|'tests\/\*\*/,
      ); // TEST_FILES too (R-224)
    }
  });

  it('R-325: the perf folder’s browser specs are end-to-end specs and code for the signatures and ESLint alike', () => {
    for (const spec of ['tests/perf/sweep.spec.ts', 'tests/perf/browser.spec.ts']) {
      expect(picomatch(E2E_SPEC_GLOBS)(spec), spec).toBe(true);
      expect(picomatch(E2E_CODE_GLOBS)(spec), spec).toBe(true);
    }
    const eslint = readFileSync(join(REPO_ROOT, 'eslint.arch.config.js'), 'utf8');
    expect(eslint).toMatch(/files: E2E_CODE_GLOBS/);
  });

  it('no signature’s scope, script or integration or sync test writes a path class out again: each builds from paths.ts (R-167, R-199)', () => {
    const uncommented = (text: string) => text.split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l));
    // A scope names test code, stories or end-to-end specs only through TEST_CODE, TEST_FILES, STORIES, E2E_SPEC_GLOB, E2E_HELPER_GLOB.
    // Every file that holds signatures (review F1 of 0dbbca8: the ones over test code moved to their own file), each read.
    const scopesOf = (f: string) => scopeValues(uncommented(readFileSync(join(REPO_ROOT, f), 'utf8')));
    // A list the formatter broke over lines (`scope: [`, a glob a line, `],`) is read to its `]`: its test glob is seen.
    const broken = scopeValues([
      '  scope: [',
      "    'packages/*/src/**/*.ts',",
      "    '**/*.test.ts',",
      '  ],',
      '  x: 1,',
    ]);
    expect([broken.length, /\.test\.ts/.test(broken[0] ?? ''), /x: 1/.test(broken[0] ?? '')]).toEqual([1, true, false]);
    const signatureFiles = fg
      .sync('scripts/arch/*.ts', { cwd: REPO_ROOT, ignore: ['**/*.test.ts'] })
      .filter((f) => /: Signature\[\] = \[/.test(readFileSync(join(REPO_ROOT, f), 'utf8')));
    expect(signatureFiles.sort()).toEqual([
      'scripts/arch/command-signatures.ts',
      'scripts/arch/date-signatures.ts',
      'scripts/arch/host-signatures.ts',
      'scripts/arch/property-signatures.ts',
      'scripts/arch/signatures.ts',
      'scripts/arch/test-signatures.ts',
    ]);
    for (const f of signatureFiles) expect(scopesOf(f).length, f).toBeGreaterThan(5);
    const scopes = signatureFiles.flatMap(scopesOf);
    for (const l of scopes)
      expect(l.replace(/^.*?\bscope:/, '').replace(/\ballowed:.*$/, '')).not.toMatch(
        /\.test\.ts|testing\.ts|arbitraries|stories|tests\/e2e|'tests\/\*\*/,
      ); // TESTS_TS too (R-224)
    // A script or a test of the integration or sync tiers tells test code, specs and the e2e folder through paths.ts, not
    // by suffix or a written folder (fixture.test.ts's walk, operations.test.ts's filter, e2e-only.ts's folder did).
    const byHand =
      /endsWith\('(\.test\.ts|\.spec\.ts|\/testing\.ts)'\)|includes\('\/(seed|testing)\/?'\)|['`]tests\/e2e\/?['`]/;
    const files = fg.sync(
      ['scripts/**/*.{ts,mjs}', 'tests/integration/*.test.ts', 'tests/sync/*.test.ts', ...PACKAGE_TESTS],
      { cwd: REPO_ROOT, ignore: ['scripts/**/*.test.ts', 'scripts/lib/paths.ts'] },
    );
    expect(files.length).toBeGreaterThan(50);
    for (const f of files)
      expect(uncommented(readFileSync(join(REPO_ROOT, f), 'utf8')).join('\n'), f).not.toMatch(byHand);
  });
});

describe('what a path is (ADR 048, Q23; ADR 205)', () => {
  it('docs/spec is the spec, the rest of docs/ and the agent’s changelog documentation, everything else other', () => {
    const cases: [string, PathKind][] = [
      ['docs/progress.md', 'docs'],
      ['docs/spec/ui.md', 'spec'],
      ['docs/generated/fields.md', 'docs'],
      ['docs/adr/205-x.md', 'docs'],
      ['apps/app/src/store.ts', 'other'],
      ['tests/e2e/inbox.spec.ts', 'other'],
      ['CLAUDE.md', 'other'],
      ['packages/ui/tokens.css', 'other'],
      ['somewhere/docs/x.md', 'other'],
      ['apps/agent/CHANGELOG.md', 'docs'], // ADR 253: its release's notes, beside its version bump
      ['apps/agent/README.md', 'other'], // every download carries it
    ];
    for (const [p, kind] of cases) expect(pathKind(p), p).toBe(kind);
  });

  it('every TypeScript file under tests/ is in a project npm run typecheck checks (ADR 097)', () => {
    const include = ['tsconfig.e2e.json', 'tsconfig.tests.json'].flatMap(
      (f) => (JSON.parse(readFileSync(join(REPO_ROOT, f), 'utf8')) as { include: string[] }).include,
    );
    const files = git(['ls-files', '--cached', '--others', '--exclude-standard', 'tests'], { cwd: REPO_ROOT })
      .split('\n')
      .filter((p) => p.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((p) => !include.some((glob) => matchesGlob(p, glob)))).toEqual([]);
  });

  it('every TypeScript file under infra/ is in a project npm run typecheck checks: the relay a server runs', () => {
    const { include } = JSON.parse(readFileSync(join(REPO_ROOT, 'tsconfig.infra.json'), 'utf8')) as {
      include: string[];
    };
    const scripts = (
      JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    ).scripts;
    expect(scripts['typecheck']).toContain('tsc -p tsconfig.infra.json');
    const files = git(['ls-files', '--cached', '--others', '--exclude-standard', 'infra'], { cwd: REPO_ROOT })
      .split('\n')
      .filter((p) => p.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(3);
    expect(files.filter((p) => !include.some((glob) => matchesGlob(p, glob)))).toEqual([]);
  });

  it('git ignores everything a full run writes into its checkout, so none of it reads as a change there (ADR 078 traces, 2026-10-12)', () => {
    const o = fullRunOutputs('2c2d8bf0123');
    for (const p of [
      o.log,
      o.stepLog('test:evolu'),
      o.e2eJson,
      o.visualJson,
      `${o.traces}/2c2d8bf/webkit-trash.spec.ts-41.zip`,
    ]) {
      expect(git(['check-ignore', '--no-index', p], { allowFail: true }), p).toBe(p);
    }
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
    expect([
      isSpecTest('tests/chaos/browsers.spec.ts'),
      isSpecTest('tests/chaos/replicas.test.ts'),
      isSpecTest('tests/e2e/sync-status.spec.ts'),
      isSpecTest('scripts/lib/paths.test.ts'),
    ]).toEqual([false, true, true, false]);
    const listed = specTestPaths(REPO);
    expect([listed.includes('tests/chaos/browsers.spec.ts'), listed.includes('tests/e2e/sync-status.spec.ts')]).toEqual(
      [false, true],
    );
    expect(listed.every(isSpecTest)).toBe(true);
  });

  it('Vitest runs every unit test that spec IDs count, so none is linked but never run', () => {
    const unitPatterns = TEST_GLOBS.flatMap((g) =>
      g.endsWith('.{test,spec}.ts') ? [g.replace('.{test,spec}.ts', '.test.ts')] : g.endsWith('.test.ts') ? [g] : [],
    );
    for (const g of unitPatterns) expect(UNIT_TEST_GLOBS, g).toContain(g);
  });
});
