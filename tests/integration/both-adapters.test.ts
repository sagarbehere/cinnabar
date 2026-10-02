import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ON_BOTH_ADAPTERS } from '../../vitest.config';

// ADR 049, decision 3: a file listed to run on both adapters must make its cores with testCore(), or
// its Evolu run would test the stand-in twice and pass (review note, 2026-10-02).
describe('the files that run on both adapters', () => {
  it('make every core with testCore(), never createTestCore()', () => {
    for (const file of ON_BOTH_ADAPTERS) {
      const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
      expect(text, file).toContain('await testCore(');
      expect(text, file).not.toMatch(/\bcreateTestCore\(/);
    }
  });
});
