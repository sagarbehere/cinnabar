import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from './paths';
import { AREAS, specFrontmatter, specIdsIn } from './spec-ids';
import { testDir } from '../../tests/setup/test-dir';

/** The areas the spec files under `repo` declare (`areas: [..]`); a file without them is spec:check's to report. */
const specAreas = (repo: string): string[] =>
  [
    ...new Set(
      readSources(repo, ['docs/spec/*.md']).flatMap((f) => {
        const areas = (specFrontmatter(f.content) as { areas?: unknown } | null)?.areas;
        return Array.isArray(areas) ? areas.filter((a): a is string => typeof a === 'string') : [];
      }),
    ),
  ].sort();

describe('spec areas and IDs (R-170)', () => {
  it('the areas are what the spec files declare, a file without front matter adding none', () => {
    const repo = testDir('spec-areas');
    mkdirSync(join(repo, 'docs/spec'), { recursive: true });
    writeFileSync(join(repo, 'docs/spec/a.md'), '---\nareas: [VIEW, DROP]\nphase: 1\n---\n# A\n');
    writeFileSync(join(repo, 'docs/spec/b.md'), '---\nareas: [DATA]\nphase: 2\n---\n');
    writeFileSync(join(repo, 'docs/spec/c.md'), '# no front matter\n');
    expect(specAreas(repo)).toEqual(['DATA', 'DROP', 'VIEW']);
  });

  it('the written list is exactly the areas this repo’s spec files declare (D9)', () => {
    expect([...AREAS]).toEqual(specAreas(REPO_ROOT));
  });

  it('an ID is one of this repo’s areas and two digits, or three from 100; a review finding or a backlog id is not', () => {
    expect(specIdsIn('[DROP-04] and [UI-58], not [R-166], [B-09] or [DROP-4]')).toEqual(['DROP-04', 'UI-58']);
    expect(specIdsIn('[UI-101] and [CMD-100], not [UI-007], [UI-1000] or [UI-0101]')).toEqual(['UI-101', 'CMD-100']);
  });
});
