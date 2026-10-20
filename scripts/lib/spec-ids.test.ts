import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from './paths';
import { AREAS, specFrontmatter, specIdsIn } from './spec-ids';

/** The areas the spec files under `repo` declare (`areas: [..]`); a file without them is spec:check's to report. */
const specAreas = (repo: string): string[] =>
  [...new Set(readSources(repo, ['docs/spec/*.md']).flatMap((f) => {
    const areas = (specFrontmatter(f.content) as { areas?: unknown } | null)?.areas;
    return Array.isArray(areas) ? areas.filter((a): a is string => typeof a === 'string') : [];
  }))].sort();

describe('spec areas and IDs (R-170)', () => {
  it('the areas are what the spec files declare, a file without front matter adding none', () => {
    const repo = mkdtempSync(join(tmpdir(), 'spec-areas-'));
    try {
      mkdirSync(join(repo, 'docs/spec'), { recursive: true });
      writeFileSync(join(repo, 'docs/spec/a.md'), '---\nareas: [VIEW, DROP]\nphase: 1\n---\n# A\n');
      writeFileSync(join(repo, 'docs/spec/b.md'), '---\nareas: [DATA]\nphase: 2\n---\n');
      writeFileSync(join(repo, 'docs/spec/c.md'), '# no front matter\n');
      expect(specAreas(repo)).toEqual(['DATA', 'DROP', 'VIEW']);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('the written list is exactly the areas this repo’s spec files declare (D9)', () => {
    expect([...AREAS]).toEqual(specAreas(REPO_ROOT));
  });

  it('an ID is one of this repo’s areas and two digits; a review finding or a backlog id is not', () => {
    expect(specIdsIn('[DROP-04] and [UI-58], not [R-166], [B-09] or [DROP-4]')).toEqual(['DROP-04', 'UI-58']);
  });
});
