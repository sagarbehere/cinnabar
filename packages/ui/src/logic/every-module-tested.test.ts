// docs/architecture.md §2: logic beyond a few lines goes to a tested `.ts` module. Every module of ui's `src/logic` is
// imported by a test file (not only for its types), or is exempt below with its reason. A new module fails here until it is either.
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isTestFile, REPO_ROOT, TEST_GLOBS } from '../../../../scripts/lib/paths';

const LOGIC = relative(REPO_ROOT, __dirname);

/** The modules no test imports, each with its reason. A name leaves when a test imports it (the test below says so). */
const EXEMPT: Readonly<Record<string, string>> = {
  'device-value':
    'tested through its two users, the theme and the text size (`startTheme`, `startTextSize` in design.test.ts)',
  'near-day': 'its words tested through the date formats that show them (`formatDue` and the chips in format.test.ts)',
  'settings-part': 'a type and its injection key, read with a default: no logic',
};

/** ui's logic modules, by name: every `.ts` of `src/logic` but the barrel and the tests. */
const modules = (): string[] =>
  globSync('*.ts', { cwd: __dirname })
    .filter((f) => f !== 'index.ts' && !isTestFile(join(LOGIC, f)))
    .map((f) => f.slice(0, -'.ts'.length))
    .sort();

/** Whether an import's clause names types alone: `{ type A, type B }` (with `import type`, the keyword says so). */
const typesOnly = (clause: string): boolean => {
  const named = /^\{([^}]*)\}$/.exec(clause.trim())?.[1];
  const names =
    named
      ?.split(',')
      .map((n) => n.trim())
      .filter(Boolean) ?? [];
  return names.length > 0 && names.every((n) => n.startsWith('type '));
};

/** What a test file's code imports for more than its types (a type gives a test nothing to run), as written. */
function valueImports(source: string): string[] {
  const statics = [...source.matchAll(/\bimport\s+(type\s)?([^'";]*?)\bfrom\s+'([^']+)'/g)].flatMap((m) =>
    m[1] || typesOnly(m[2] as string) ? [] : [m[3] as string],
  );
  const dynamics = [...source.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)].map((m) => m[1] as string);
  return [...statics, ...dynamics];
}

/** The logic modules some test file in the repo imports by a relative path. */
function imported(): Set<string> {
  const tests = globSync(TEST_GLOBS, { cwd: REPO_ROOT, exclude: ['**/node_modules/**'] });
  const found = new Set<string>();
  for (const file of tests)
    for (const spec of valueImports(readFileSync(join(REPO_ROOT, file), 'utf8'))) {
      if (!spec.startsWith('.')) continue;
      const target = join(dirname(file), spec);
      if (dirname(target) === LOGIC) found.add(target.slice(LOGIC.length + 1));
    }
  return found;
}

describe('every logic module of ui is tested (architecture §2)', () => {
  it('reads value imports, static and dynamic, and leaves out type-only ones, by `import type` or every name a `type`', () => {
    const source = [
      "import { a, type B } from './one';",
      "import type { C } from './two';",
      "import {\n  d,\n  e,\n} from '@x';",
      "import {\n  f,\n} from './three';",
      "const g = await import('./four');",
      "import { type H, type I } from './five';",
      "import {\n  type J,\n} from './six';",
      "import K, { type L } from './seven';",
      "import * as M from './eight';",
    ].join('\n');
    expect(valueImports(source)).toEqual(['./one', '@x', './three', './seven', './eight', './four']);
  });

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
