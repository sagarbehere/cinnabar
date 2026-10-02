/**
 * Ownership signatures (ADR 046, docs/architecture.md §1 and §3): code patterns that may appear only
 * in the module that owns their concept. Each names its owner, so the failure message says where the
 * code should go. A line can carry a reasoned exception: `// arch-exception(<id>): <why>` on the line
 * itself or the line above.
 */

export interface Signature {
  id: string;
  /** Matched line by line. */
  pattern: RegExp;
  /** A further condition on the lines around a match (for a pattern that spans lines). */
  context?: (lines: readonly string[], i: number) => boolean;
  /** Where the check applies (globs, from the repo root). */
  scope: string[];
  /** Files allowed to contain the pattern: the owner. */
  allowed: string[];
  /** What to use instead, for the message. */
  owner: string;
  /** Also look in test files, stories and test helpers (they're excluded otherwise). */
  includeTests?: boolean;
}

const PRODUCT = ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'];
const COMPONENTS = ['packages/ui/src/components/**/*.vue', 'apps/*/src/**/*.vue'];
const E2E_SPECS = ['tests/e2e/**/*.spec.ts'];
const EVERYTHING = [...PRODUCT, 'packages/*/src/**/*.css', 'scripts/**/*.{ts,mjs}', 'tests/**/*.ts'];

/** The checks themselves: their code and tests spell out the patterns they look for. */
export const CHECKER = ['scripts/arch/**', 'scripts/review/guard*'];

/** Files no signature looks at. */
export const EXCLUDED = ['**/node_modules/**', '**/dist/**', '**/generated/**'];
/** Tests, stories and test helpers: only signatures with `includeTests` look at them. */
export const TEST_CODE = ['**/*.test.ts', '**/*.story.vue', '**/stories/**', 'packages/*/src/testing.ts', 'packages/*/src/arbitraries.ts'];

/**
 * Whether line `i` comes straight after a doc comment: the line before closes a comment whose opener
 * is a doc-comment opener at the start of its line. A license header, an eslint-disable comment or a
 * short comment after code on the same line doesn't count.
 */
function afterDocComment(lines: readonly string[], i: number): boolean {
  const prev = lines[i - 1] ?? '';
  if (!/\*\/\s*$/.test(prev)) return false;
  for (let j = i - 1; j >= 0; j--) {
    const line = lines[j] as string;
    const at = j === i - 1 ? line.lastIndexOf('/*', line.lastIndexOf('*/')) : line.lastIndexOf('/*');
    if (at !== -1) return line.slice(0, at).trim() === '' && line.startsWith('/**', at);
  }
  return false;
}

export const SIGNATURES: Signature[] = [
  { id: 'locale-date-format', pattern: /\.toLocale(Date|Time)?String\(/, scope: PRODUCT, allowed: [], owner: 'the date formatters in packages/ui/src/logic/format.ts' },
  { id: 'clock-now', pattern: /\bDate\.now\(\)/, scope: PRODUCT, allowed: ['packages/core/src/context.ts', 'packages/ui/src/logic/timing.ts'], owner: 'ctx.clock (core Clock) or a timing.ts helper' },
  {
    id: 'clock-new-date', pattern: /\bnew Date\(/, scope: PRODUCT,
    allowed: ['packages/core/src/context.ts', 'packages/core/src/dates.ts', 'packages/filter/src/dates.ts', 'packages/ui/src/logic/format.ts', 'packages/ui/src/logic/timing.ts'],
    owner: 'the Clock for now/today, filter/src/dates.ts for arithmetic, ui/logic/format.ts for display',
  },
  { id: 'raw-sql-string-search', pattern: /JSON\.stringify\([^)]*\)\.includes\(/, scope: PRODUCT, allowed: [], owner: 'hasRawSql / foldFilter in packages/filter' },
  { id: 'order-key-generation', pattern: /\bgenerate(N)?Keys?Between\b/, scope: PRODUCT, allowed: ['packages/core/src/ordering.ts'], owner: 'keyBetween / appendKey in packages/core/src/ordering.ts' },
  { id: 'hand-written-plural', pattern: /[!=]==?\s*1\s*\?\s*(''|'s'|"")\s*:\s*('s'|''|"s")/, scope: PRODUCT, allowed: ['packages/core/src/plural.ts'], owner: 'plural() in packages/core/src/plural.ts' },
  { id: 'iso-date-regex', pattern: /\\d\{4\}-\\d\{2\}-\\d\{2\}/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts'], owner: 'isIsoDate in packages/filter/src/dates.ts' },
  { id: 'weekday-names', pattern: /['"](Mon|Sun)(day)?['"]\s*,\s*['"](Tue|Mon)(sday|day)?['"]/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts', 'packages/ui/src/logic/format.ts'], owner: 'weekday names in packages/ui/src/logic/format.ts' },
  { id: 'month-names', pattern: /['"]Jan(uary)?['"]\s*,\s*['"]Feb/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts', 'packages/ui/src/logic/format.ts'], owner: 'month names in packages/ui/src/logic/format.ts' },
  { id: 'storage-outside-core', pattern: /\bstorage\.(query|mutate)\(/, scope: ['apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'], allowed: [], owner: 'a core function (the app and the UI never run SQL)' },
  { id: 'literal-property-key', pattern: /['"]priority['"]/, scope: PRODUCT, allowed: [], owner: 'the property bound to P (Q18), found by id, never by a literal key' },
  { id: 'literal-device-label', pattern: /['"]hermes['"]/, scope: PRODUCT, allowed: ['packages/core/src/app-info.ts'], owner: 'the device names next to packages/core/src/app-info.ts' },
  { id: 'literal-key-glyph', pattern: /[⌘⇧⌥⏎⌫⎋]/, scope: COMPONENTS, allowed: [], owner: 'formatKeys / the key-hint helper, from the command registry' },
  { id: 'timer-literal', pattern: /set(Timeout|Interval)\(.*,\s*\d+\s*\)|^\s*\}\s*,\s*\d{2,}\s*\)/, scope: PRODUCT, allowed: ['packages/ui/src/logic/timing.ts'], owner: 'a named constant in packages/ui/src/logic/timing.ts' },
  { id: 'catch-to-fallback', pattern: /\.catch\(\s*\(\s*\)\s*=>/, scope: PRODUCT, allowed: [], owner: 'report() for errors; an explicit check (e.g. viewNeedsRepair) for expected cases' },
  { id: 'store-state-assignment', pattern: /\bstore!?\.state\.[\w.?]+\s*=(?!=)/, scope: ['apps/*/src/**/*.vue'], allowed: [], owner: 'a store action or a command' },
  { id: 'e2e-wait-literal', pattern: /waitForTimeout\(\s*\d/, scope: E2E_SPECS, allowed: ['tests/e2e/support.ts'], owner: 'an intent-named wait in tests/e2e/support.ts, or waiting for a condition' },
  { id: 'e2e-platform', pattern: /process\.platform/, scope: E2E_SPECS, allowed: ['tests/e2e/support.ts'], owner: 'key() in tests/e2e/support.ts' },
  { id: 'e2e-app-handle', pattern: /__todos/, scope: E2E_SPECS, allowed: ['tests/e2e/support.ts'], owner: 'a typed helper in tests/e2e/support.ts' },
  {
    id: 'e2e-storage', pattern: /\bstorage\.(query|mutate)\b/, scope: E2E_SPECS, allowed: ['tests/e2e/support.ts'],
    owner: 'storedTask() (reads through core) or syncedChange() (another device writes) in tests/e2e/support.ts (ADR 049)',
  },
  {
    id: 'test-reads-storage', pattern: /\bstorage\.query\b/, scope: ['packages/core/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'], allowed: [],
    owner: 'core reads, or storedRows() in packages/core/src/testing.ts for rules about rows (ADR 049)', includeTests: true,
  },
  { id: 'git-outside-lib', pattern: /\b(execFileSync|execFile|spawnSync|spawn|execSync|exec)\(\s*['"`]git\b/, scope: ['scripts/**/*.{ts,mjs}', 'tests/**/*.ts'], allowed: ['scripts/lib/git.ts', ...CHECKER], owner: 'git() in scripts/lib/git.ts', includeTests: true },
  {
    id: 'stacked-doc-comment', pattern: /^\s*\/\*\*/, context: afterDocComment, scope: EVERYTHING, allowed: CHECKER, includeTests: true,
    owner: 'one doc comment per declaration: merge them, or move the code that came between them',
  },
  { id: 'suppression-without-reason', pattern: /(eslint|stylelint)-disable(-next-line|-line)?(?![^\n]*\s--\s+\S)|jscpd:ignore-start(?![^\n]*\s--\s+\S)/, scope: EVERYTHING, allowed: CHECKER, owner: 'a reason after " -- " (docs/architecture.md §7)', includeTests: true },
  { id: 'exception-without-reason', pattern: /arch-exception\([^)]*\)\s*:?\s*(\*\/)?\s*$/, scope: EVERYTHING, allowed: CHECKER, owner: 'a reason after the colon (docs/architecture.md §7)', includeTests: true },
];
