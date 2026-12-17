// docs/architecture.md §2: logic beyond a few lines goes to a tested `.ts` module. Every module of ui's `src/logic` is
// imported by a test file (not only for its types), or is exempt below with its reason. A new module fails here until it is either.
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../../scripts/lib/imports';
import { isTestFile, REPO_ROOT, TEST_GLOBS } from '../../../../scripts/lib/paths';

const LOGIC = relative(REPO_ROOT, __dirname);

/** The modules no test imports, each with its reason. A name leaves when a test imports it (the test below says so). */
const EXEMPT: Readonly<Record<string, string>> = {
  'device-value':
    'tested through its two users, the theme and the text size (`startTheme`, `startTextSize` in design.test.ts)',
  'near-day': 'its words tested through the date formats that show them (`formatDue` and the chips in format.test.ts)',
  'settings-part': 'a type and its injection key, read with a default: no logic',
  'this-device': 'two strings, no logic: the [UI-120] end-to-end test checks both on screen',
};

/** ui's logic modules, by name: every `.ts` of `src/logic` but the barrel and the tests. */
const modules = (): string[] =>
  globSync('*.ts', { cwd: __dirname })
    .filter((f) => f !== 'index.ts' && !isTestFile(join(LOGIC, f)))
    .map((f) => f.slice(0, -'.ts'.length))
    .sort();

/** The logic modules some test file in the repo imports by a relative path. */
function imported(): Set<string> {
  const tests = globSync(TEST_GLOBS, { cwd: REPO_ROOT, exclude: ['**/node_modules/**'] });
  const found = new Set<string>();
  for (const file of tests)
    for (const { spec, typesOnly } of importsOf(file, readFileSync(join(REPO_ROOT, file), 'utf8'))) {
      if (typesOnly || !spec.startsWith('.')) continue; // a type gives a test nothing to run
      const target = join(dirname(file), spec);
      if (dirname(target) === LOGIC) found.add(target.slice(LOGIC.length + 1));
    }
  return found;
}

describe('every logic module of ui is tested (architecture §2)', () => {
  it('each module is imported by a test, or exempt with its reason', () => {
    const all = modules();
    expect(all.length).toBeGreaterThan(50);
    const tested = imported();
    expect(
      all.filter((m) => !tested.has(m) && !(m in EXEMPT)),
      'a logic module no test imports: test it, or exempt it with a reason',
    ).toEqual([]);
    expect(
      Object.keys(EXEMPT).filter((m) => tested.has(m) || !all.includes(m)),
      'exempt, but imported by a test (or gone): remove it from EXEMPT',
    ).toEqual([]);
    expect(Object.values(EXEMPT).every((reason) => reason.trim().length > 0)).toBe(true);
  });
});
