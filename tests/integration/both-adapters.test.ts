import { readFileSync } from 'node:fs';
import { matchesGlob, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitLines } from '../../scripts/lib/git';
import { PERF_TEST_GLOBS } from '../../scripts/lib/paths';
import { CALLS_TEST_CORE, ON_BOTH_ADAPTERS } from '../../vitest.config';
import { REPO_ROOT } from '../../scripts/lib/paths';

const read = (file: string) => readFileSync(join(REPO_ROOT, file), 'utf8');

// ADR 049, decision 3 (Q60): `testCore()` means "both adapters", so the Evolu run takes every file that calls it.
describe('the files that run on both adapters', () => {
  it('are every test file that calls testCore(), found here by git, not by the config’s globs', () => {
    const tracked = gitLines(['ls-files', '*.test.ts'], { cwd: REPO_ROOT })
      .filter((f) => !PERF_TEST_GLOBS.some((g) => matchesGlob(f, g)) && CALLS_TEST_CORE.test(read(f))).sort(); // perf runs alone (ADR 051)
    expect(ON_BOTH_ADAPTERS).toEqual(tracked);
    // The four the hand list missed (R-104), so an empty derivation can't pass.
    for (const f of ['device', 'ordering', 'own-values', 'row-edit']) expect(ON_BOTH_ADAPTERS).toContain(`packages/core/src/${f}.test.ts`);
  });

  // Its Evolu run would test the stand-in twice and pass (review note, 2026-10-02).
  it('make every core with testCore(), never createTestCore()', () => {
    for (const file of ON_BOTH_ADAPTERS) expect(read(file), file).not.toMatch(/\bcreateTestCore\(/);
  });

  it('see a call, not the name quoted in a string', () => {
    const call = ['const t = await', 'testCore();'].join(' '); // joined, so this file doesn't call it itself
    expect(CALLS_TEST_CORE.test(call)).toBe(true);
    expect(CALLS_TEST_CORE.test("expect(text).toContain('await testCore(');")).toBe(false);
  });
});
