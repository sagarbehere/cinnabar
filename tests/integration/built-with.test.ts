// [UI-117] ADR 235 decision 4: About's *Built with* says each project's licence as its packages declare it, so a
// licence change upstream fails here rather than leaving the page wrong.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILT_WITH } from '../../packages/ui/src/logic/about';
import { REPO_ROOT } from '../../scripts/lib/paths';

/** A package's declared licence (SPDX) in the words About uses. */
const WORDS: Record<string, string> = { MIT: 'MIT', 'Apache-2.0 OR MIT': 'MIT or Apache 2.0', 'OFL-1.1': 'OFL' };

describe('About’s Built with (ADR 235)', () => {
  it('[UI-117] each project’s licence is what its packages declare', () => {
    for (const project of BUILT_WITH)
      for (const name of project.packages) {
        const spdx = (
          JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', name, 'package.json'), 'utf8')) as {
            license: string;
          }
        ).license;
        expect(WORDS[spdx], `${name}: ${spdx}`).toBe(project.licence);
      }
    expect(BUILT_WITH.filter((b) => b.packages.length === 0).map((b) => b.name)).toEqual(['SQLite']); // inside Evolu's
  });
});
