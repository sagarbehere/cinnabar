// The ownership signatures over test code (ADR 046): end-to-end specs and helpers, tests' storage, command contexts,
// temporary folders, the fixture's day and a test's name. `signatures.ts` holds the rest and lists these with its own.
import {
  CHAOS_DIR,
  E2E_CODE_GLOBS,
  PACKAGE_TESTS,
  REPO_ROOT,
  TEST_CODE,
  TEST_FILES,
  TEST_SUPPORT,
  TESTS_TS,
  UNIT_TEST_GLOBS,
} from '../lib/paths';
import { globSync } from 'node:fs';
import picomatch from 'picomatch';
import { BUILTIN_VIEWS } from '../../packages/core/src/views';
import vitestConfig from '../../vitest.config';
import { replicaTimeoutMs } from '../lib/load-limits';
import { CHECKER, E2E_HELPERS, E2E_SPECS, EVERYTHING, type Signature } from './scopes';

/** `e2e-wait-literal`: a number given to `waitForTimeout` (on its line or the next) or to a `setTimeout` sleep in a spec (R-14, review F1 of `b7dec10`). */
function waitLiteral(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  return !/\bwaitForTimeout\(\s*$/.test(line) || /^\s*\d/.test(lines[i + 1] ?? '');
}

/** `test-timeout-literal`'s forms with a number: `{ timeout: 5000 }`, `test.setTimeout(240_000)`, and Vitest's last argument, `}, 30_000);`. */
const BOUND_NUMBER = /\btimeout:\s*\d|\b(?:test|it)\.setTimeout\(\s*\d|^\s*\}\s*,\s*\d[\d_]*\s*\)\s*;?\s*$/;
/** …and with a constant's name alone: `{ timeout: AGREE_MS }`, `test.setTimeout(LONG_MS)`. */
const BOUND_NAME = /\btimeout:\s*([A-Z][A-Z\d_]*)\s*[,}]|\b(?:test|it)\.setTimeout\(\s*([A-Z][A-Z\d_]*)\s*\)/;
/** …given to a test on a line of its own, as the formatter splits `}, 30_000);`: a number, a constant's name or a sum of them. */
const BOUND_ALONE = /^\s*(?:\d|[A-Z(])[\w\s*+/()-]*,?\s*$/;
/** …and a test helper's exported bound written as a number (`export const MANY_WRITES_MS = 30_000;`): a test imports it. */
const BOUND_EXPORTED = /^export const [A-Z][A-Z\d_]*_MS\s*=\s*\d/;
/** …and a replica test's limit as written (`REPLICA_TEST_MS`, a fixed 30 s), where `replicaTimeoutMs()` stretches it. */
const RAW_REPLICA = /\bREPLICA_TEST_MS\b/;
/** The functions that stretch a bound (`load-limits.ts`, `hangMs` in the end-to-end timing). */
const STRETCHES = /\b(?:hangMs|hangBoundMs|scaledTimeout|replicaTimeoutMs)\(/;

/** A bound alone on its line as a test's last argument: after the test's closing `},`, before its `)`. */
const lastArgumentAlone = (lines: readonly string[], i: number): boolean =>
  BOUND_ALONE.test(lines[i] as string) &&
  /^\s*\}\s*,\s*$/.test(lines[i - 1] ?? '') &&
  /^\s*\)/.test(lines[i + 1] ?? '');

/** The constant's name a bound gives (`{ timeout: NAME }`, `setTimeout(NAME)`, a last argument alone), if a name. */
function boundName(lines: readonly string[], i: number): string | undefined {
  const line = lines[i] as string;
  const named = BOUND_NAME.exec(line);
  if (named) return named[1] ?? named[2];
  const alone = lastArgumentAlone(lines, i) ? line.trim().replace(/,$/, '') : undefined;
  return alone && /^[A-Z][A-Z\d_]*$/.test(alone) ? alone : undefined;
}

/**
 * `test-timeout-literal`: a bound written as a number, or as a constant this file defines (on its line or the next)
 * without a stretch, which passes the full run's and the slow machine's factors by unseen. A name imported is its
 * module's to answer for, and a test helper's module is read too (ADR 217's amendment); an expression (`LINGER / 2`,
 * `pastCountdown(…)`) is a promptness bound or a helper's, but never as a test's own limit.
 */
function unstretchedBound(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  if (BOUND_NUMBER.test(line) || BOUND_EXPORTED.test(line) || RAW_REPLICA.test(line)) return true;
  // a test's own limit is never a promptness bound: a number or a sum (`3 * LOCK_WAIT_MS + 5_000`) unless stretched
  if (lastArgumentAlone(lines, i) && !boundName(lines, i) && !STRETCHES.test(line)) return true;
  const name = boundName(lines, i);
  if (!name) return false;
  const at = lines.findIndex((l) => new RegExp(`\\b(?:const|let)\\s+${name}\\s*=`).test(l));
  return at >= 0 && !STRETCHES.test(`${lines[at]}\n${lines[at + 1] ?? ''}`);
}

/**
 * `tsx-child-unbounded`'s forms of a child running tsx: its binary by path (`node_modules/.bin/tsx`, `join(…, '.bin',
 * 'tsx')`), Node's loader (`'--import', 'tsx'`, `--import=tsx` or `--import tsx` in a command), npx's (`'npx', ['tsx'`,
 * `npx tsx`), and tsx as the program a spawn or an MCP transport names (`spawn('tsx'`, `command: 'tsx'`). A string
 * naming tsx otherwise (`'npm run lint && tsx scripts/x.ts'`, a cache's `'tsx-501'`) is no child.
 */
const TSX_CHILD =
  /\.bin(?:\/|['"],\s*['"])tsx\b|['"]--import['"],\s*['"]tsx['"]|--import[= ]tsx\b|\bnpx['"],\s*\[\s*['"]tsx['"]|\bnpx tsx\b|\b(?:spawn|spawnSync|execFile|execFileSync|fork|execa)\(\s*['"]tsx['"]|\bcommand:\s*['"]tsx['"]/;
/** A load-scaled bound (`scripts/lib/load-limits.ts`), anywhere in the file's code. */
const LOAD_SCALED = /\b(?:replicaTimeoutMs|hangBoundMs|scaledTimeout)\(/;

interface VitestProject {
  test?: { include?: string[]; exclude?: string[]; testTimeout?: number };
}
const PROJECTS = (vitestConfig.test?.projects ?? []) as VitestProject[];
const replicaBound = (p: VitestProject): boolean => p.test?.testTimeout === replicaTimeoutMs();
const runs = (p: VitestProject, file: string): boolean =>
  picomatch.isMatch(file, p.test?.include ?? []) && !picomatch.isMatch(file, p.test?.exclude ?? []);
/**
 * The test files every Vitest project that runs them bounds by `replicaTimeoutMs()` (`vitest.config.ts`: the sync
 * project's), read from the config, so a project given that bound later is let through from its first file. The
 * Evolu project's files run in the unit project too, at its default, so they aren't among them.
 */
const REPLICA_BOUND_FILES = PROJECTS.filter(replicaBound)
  .flatMap((p) => globSync(p.test?.include ?? [], { cwd: REPO_ROOT, exclude: ['**/node_modules/**'] }))
  .filter((f) => PROJECTS.every((p) => replicaBound(p) || !runs(p, f)));

/** The sidebar's built-in buttons a spec opens a screen by: the built-in views, from their catalogue, and the Trash. */
const SIDEBAR_NAMES = [...BUILTIN_VIEWS.map((v) => v.name), 'Trash'].join('|');

/**
 * `e2e-screen-open`: a screen or view opened in a spec without its opener: a view's or Settings' key (`⌘1–9`, `⌘,`),
 * Help's (`?`), a sidebar button by a name's start or a whole built-in name, or by its title, clicked or tapped, on one
 * line or split by the formatter.
 */
const SCREEN_OPEN = new RegExp(
  [
    /press\(`\$\{mod\}\+[1-9,]`\)|keyboard\.press\('\?'\)/.source,
    /trashIcon\(.*\)\.click\(\)|name: '(?:Settings|Help)' \}\)\.(?:click|tap)\(\)/.source,
    `getByRole\\('button', \\{ name: \\/\\^(?:${SIDEBAR_NAMES})\\/ \\}\\)\\s*(?:\\.first\\(\\)\\s*)?\\.(?:click|tap)\\(\\)`,
    `(?:sidebar\\(page\\)|page)\\s*\\.getByRole\\('button', \\{ name: '(?:${SIDEBAR_NAMES})' \\}\\)\\s*\\.(?:click|tap)\\(\\)`,
    /\[title\^=[^\]]*\]["'`]\)\s*\.(?:click|tap)\(\)/.source,
  ].join('|'),
);

export const TEST_SIGNATURES: Signature[] = [
  {
    // ADR 085: `it('doesn't …')` doesn't parse, so the type checker reports it some lines away and ESLint can't read the file.
    id: 'test-name-apostrophe',
    pattern: /\b(?:describe|it|test)(?:\.\w+)*\(\s*'(?:[^'\\\n]|\\.)*'\s*[A-Za-z]/,
    scope: TEST_FILES,
    allowed: CHECKER,
    includeTests: true,
    owner:
      'the typographic ’ (or double quotes) in a test name: a straight apostrophe ends the single-quoted name early',
  },
  {
    id: 'e2e-wait-literal',
    pattern: /\bwaitForTimeout\(\s*(?:\d|$)|\bsetTimeout\(.*,\s*[1-9][\d_]*\s*,?\s*\)/,
    context: waitLiteral,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner: 'an intent-named wait in tests/e2e/support/timing.ts, or waiting for a condition',
  },
  {
    // ADR 217: a bound on waiting only catches a hang, so the full run stretches it; a number written on an expect, a
    // poll or a test overrides the config's stretched default and stays as written.
    id: 'test-timeout-literal',
    pattern: new RegExp(
      `${BOUND_NUMBER.source}|${BOUND_NAME.source}|${BOUND_ALONE.source}|${BOUND_EXPORTED.source}|${RAW_REPLICA.source}`,
    ),
    context: unstretchedBound,
    scope: [TESTS_TS, ...UNIT_TEST_GLOBS, ...TEST_SUPPORT],
    allowed: ['tests/e2e/support/timing.ts', ...CHECKER],
    includeTests: true,
    owner:
      'within, hangMs in tests/e2e/support/timing.ts; hangBoundMs, scaledTimeout, replicaTimeoutMs in scripts/lib/load-limits.ts',
  },
  {
    // A child running tsx transpiles its imports first, seconds on a busy machine, past Vitest's 5 s: the class was fixed
    // four times after a full run's timeout. The file needs a load-scaled bound, or a
    // project that gives one (REPLICA_BOUND_FILES). Blind spots: a bound in the file that isn't on the spawning test; a child
    // that loads tsx itself (`node guard-hook.mjs`), or started through a helper in another module.
    id: 'tsx-child-unbounded',
    pattern: TSX_CHILD,
    context: (lines) => !lines.some((l) => LOAD_SCALED.test(l)),
    scope: UNIT_TEST_GLOBS,
    allowed: ['scripts/arch/**/*.test.ts', ...REPLICA_BOUND_FILES], // the checker's tests spell the forms out
    includeTests: true,
    owner:
      'a load-scaled bound on the test or its describe: replicaTimeoutMs, hangBoundMs or scaledTimeout in scripts/lib/load-limits.ts',
  },
  {
    // ADR 217: a slow machine's stretch is one factor's, `SLOW_MACHINE_FACTOR` (`slowMachineMs`, `hangBoundMs`): a config,
    // script or test that asks whether the machine is slow writes a second stretch beside it. Blind spot: the variable
    // read through another name.
    id: 'slow-machine-stretch',
    pattern: /\bslowMachine\(|\bSLOW_ENV\b|E2E_SLOW_MACHINE/,
    scope: ['*.config.ts', 'scripts/**/*.ts', TESTS_TS],
    allowed: [
      'scripts/lib/load-limits.ts',
      'scripts/lib/load-limits.test.ts',
      'tests/e2e/support/server.ts',
      'tests/integration/e2e-server.test.ts',
      ...CHECKER,
    ],
    includeTests: true,
    owner: 'slowMachineMs, hangBoundMs in scripts/lib/load-limits.ts; hangMs, scaledMs in tests/e2e/support/timing.ts',
  },
  {
    id: 'e2e-platform',
    pattern: /process\.platform/,
    scope: [...E2E_CODE_GLOBS, `${CHAOS_DIR}/**/*.ts`],
    allowed: ['tests/e2e/support/platform.ts'],
    owner:
      "HOST_KEYS and hostUserAgent in tests/e2e/support/platform.ts (the browsers' platform, R-138); mod, shownKeys",
  },
  // R-193: the app's URL with its dev hooks is built once, by openApp; forms in the corpus: `${APP}&…`, a hook with its value.
  {
    id: 'e2e-app-url',
    pattern: /\$\{(?:EMPTY_)?APP\}[&?]|\b(?:EMPTY_)?APP\s*\+|[?&](?:linger|dblclick|lostGrace|seed|today)=(?:\w|\$\{)/,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner: 'openApp(page, { linger, dblclick, lostGrace, empty }) in tests/e2e/support/fixtures.ts',
  },
  // R-197: a test's command context comes from commandContext(); a hand-built one drifts (three `ui` stand-ins once).
  {
    id: 'command-context-by-hand',
    pattern: /\bediting:\s*false\b[^\n]*\bloaded:|\bloaded:[^\n]*\bediting:\s*false\b/,
    scope: [...PACKAGE_TESTS, TESTS_TS],
    allowed: ['packages/core/src/testing.ts'],
    owner: 'commandContext(t, over) in packages/core/src/testing.ts',
    includeTests: true,
  },
  {
    id: 'e2e-app-handle',
    pattern: /__cinnabar/,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner: 'a typed helper in tests/e2e/support/ (ADR 058)',
  },
  {
    // R-107: a dev hook declared by a cast of its own, on either side; `DevHooks` (apps/app/src/dev.ts) is its one shape. The names
    // are listed, not `__\w+`, since a spec's own globals (`__mouse`, `__frames`) are no dev hooks; arch.test.ts holds them to `DevHooks`.
    id: 'dev-hook-by-cast',
    pattern: /as unknown as \{\s*__(?:cinnabar|fault|holdQueue|releaseQueue|reads)\b/,
    scope: ['apps/*/src/**/*.ts', 'apps/*/src/**/*.vue', ...E2E_CODE_GLOBS],
    allowed: [],
    owner: 'DevHooks in apps/app/src/dev.ts, read through withHooks in tests/e2e/support/hooks.ts',
  },
  {
    // R-106: a landmark or the entry row found again by its role and name, or by a class. Blind spot: a role written
    // with other options or another quote; the landmarks a spec reaches only once (a pane, a form of its own) stay local.
    id: 'e2e-landmark',
    pattern:
      /getByRole\('(?:complementary', \{ name: 'Views'|status'\)|heading', \{ level: 1\b|region', \{ name: '(?:Settings|Help|Trash)'|form', \{ name: '(?:Edit|New) view')|\.entry-input\b|locator\('(?:h1|header[^']*\.subtitle)'\)/,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner:
      'tests/e2e/support/landmarks.ts (sidebar, toast, screenTitle, viewSubtitle, settings, help, trash, viewEditor) and entryRow/ENTRY_ROW in tests/e2e/support/entry.ts',
  },
  {
    // A screen or view opened in a spec waits for the job it queued, through one opener (a row acted on at once may be
    // one the opening job is redrawing). Blind spot: a key or a view's button kept in a variable, or a spec's own
    // helper; the openers' doc comment says why they wait.
    id: 'e2e-screen-open',
    pattern: SCREEN_OPEN,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner: 'openView, openViewByKey, openTrash, openSettings, openHelp in tests/e2e/support/screens.ts',
  },
  {
    id: 'e2e-storage',
    pattern: /\bstorage\??\.(query|mutate)\b/,
    scope: E2E_SPECS,
    allowed: [E2E_HELPERS],
    owner:
      'storedTask() (reads through core) or syncedChange() (another device writes) in tests/e2e/support/device.ts (ADR 049)',
  },
  {
    // ADR 120: reads and writes. Blind spot: an adapter under another name (`a.mutate`, a destructured `mutate`); storage's own
    // tests and tests/integration/, which test the adapter and SQLite themselves, write that way or stay outside the scope.
    // R-195: a row written through `Tx` is signed by this device; one from elsewhere comes through writtenElsewhere(). `Tx`'s own tests write through it.
    // Not seen: an adapter or a `Tx` under another name than `storage`/`tx` (the named blind spot; the allowed files write so).
    id: 'test-storage',
    pattern: /\bstorage\??\.(query|mutate)\b|\btx\.(update|insert|upsert|upsertKnown|touch)\(/,
    scope: [...PACKAGE_TESTS, 'tests/sync/**/*.ts'],
    allowed: ['packages/core/src/testing.ts', 'packages/core/src/tx.test.ts', 'packages/core/src/undo-rows.test.ts'],
    owner:
      'core reads, storedRows() for rules about rows, writtenElsewhere()/storedAs() for rows from elsewhere, in packages/core/src/testing.ts (ADR 049, ADR 120)',
    includeTests: true,
  },
  {
    // R-451: a done copy a test stores is the row the step's end writes (`doneCopyStored`: its id from its columns, done with
    // its completion time); a hand-written one drifted into five shapes, none the writer's. The forms: `writtenElsewhere`,
    // `storedAs`, a `mutate` or an `upsert` naming `repeat_of:` on one line, or in a call the formatter broke over lines (up to
    // 8 lines, `brokenLines`). Blind spot: the columns built apart from the write (a values object passed in), a write past
    // those 8 lines or inside a block body, and a raw row a reader's test hands to a pure function.
    id: 'done-copy-by-hand',
    pattern: /\b(?:writtenElsewhere|storedAs|mutate|upsert)\b.*\brepeat_of:/,
    scope: [...PACKAGE_TESTS, TESTS_TS],
    allowed: ['packages/core/src/testing.ts'], // a reader's or an import check's malformed copy takes a reasoned exception
    owner: 'doneCopyStored(t, series, date, o) in packages/core/src/testing.ts, or completing the series',
    includeTests: true,
  },
  {
    // A test opens Evolu through storage's `openTestEvolu`, which keeps it in memory under the shared worker's folder and
    // closes it when the file ends. Allowed: the opener's own tests.
    id: 'evolu-opened-by-hand',
    pattern: /\bopenEvoluNode\(/,
    scope: [...PACKAGE_TESTS, TESTS_TS],
    allowed: ['packages/storage/src/testing.ts', 'packages/storage/src/evolu/open.test.ts'],
    owner: 'openTestEvolu in packages/storage/src/testing.ts (core: openTestCore)',
    includeTests: true,
  },
  {
    // ADR 120: another device's signer and the tables that carry one are core's facts (`OTHER_DEVICE`, `isSigned`, in
    // tables.ts), read by every test helper; the forms: the signer's literal, and a signed table derived from the schema.
    id: 'other-device-literal',
    pattern: /['"]other-device['"]|['"]updated_by['"]\s+in\b/,
    scope: [...PACKAGE_TESTS, TESTS_TS],
    allowed: ['packages/core/src/tables.ts', 'packages/core/src/tables.test.ts'], // the fact, and its test against the schema
    owner: 'OTHER_DEVICE, isSigned in packages/core/src/tables.ts (testing.ts re-exports OTHER_DEVICE)',
    includeTests: true,
  },
  {
    // ADR 163 (B-33): a temporary folder has one maker, which removes it when disposed; a test's goes with the test or its file.
    // The forms: Node's `mkdtemp`, `mkdtempSync` and `mkdtempDisposable(Sync)`, called from `node:fs` or `node:fs/promises`.
    id: 'temp-dir-by-hand',
    pattern: /\bmkdtemp(?:Sync|Disposable|DisposableSync)?\s*\(/,
    scope: EVERYTHING,
    allowed: ['scripts/lib/temp-dir.ts', 'scripts/arch/test-signatures.ts', 'scripts/arch/signatures.test.ts'],
    includeTests: true, // the two that name the pattern
    owner:
      'tempDir (`using`) in scripts/lib/temp-dir.ts; in a test testDir or fileDir from tests/setup/test-dir.ts (ADR 163)',
  },
  {
    // R-103: the reference day has one owner. Instants on that day (`'2026-09-27T08:00:00.000Z'`) stay literal: a stored time, not the
    // day. Allowed: the seed's dataset, whose dates are written out as the mocks and the spec's examples show them, and the clock's own
    // tests, a table of instants and zones in which a date is an example, not the fixture's day.
    id: 'fixture-date-literal',
    pattern: /2026-09-27(?!T)|Date\.UTC\(2026,\s*8,\s*27\b/,
    scope: [...TEST_CODE, TESTS_TS],
    allowed: ['packages/filter/src/testing.ts', 'packages/core/src/clock.test.ts', ...CHECKER],
    owner: 'FIXTURE_TODAY in packages/filter/src/testing.ts (or a date derived from it with addDays)',
    includeTests: true,
  },
  {
    // A comment stripped by a regex eats a `/*` or `//` inside a string (an Objective-C `@"https://…"`, a URL) and reads a
    // CSS or a component's script as one language: the stripper that reads strings and each language is `codeOf`.
    // The forms: a block comment removed by `.replace(/\/\*…`, a line comment by `/\/\/.*$/`.
    id: 'comment-stripped-by-hand',
    pattern: /\.replace\(\s*\/\\\/\\\*|\/\\\/\\\/\.\*\$\//,
    scope: EVERYTHING,
    allowed: ['scripts/lib/comments.ts', ...CHECKER],
    owner: 'codeOf, withoutComments in scripts/lib/comments.ts (and importsOf in scripts/lib/imports.ts for imports)',
    includeTests: true,
  },
];
