import { describe, expect, it } from 'vitest';
import { componentsNoStoryDraws, storyAndComponentFiles } from '../../scripts/test-impact/strict-snapshots';
import { REPO_ROOT } from '../../scripts/lib/paths';

const REPO = REPO_ROOT;

describe('the stories (ADR 116)', () => {
  it('[UI-28] every component under packages/ui/src/components is drawn in a story, its own or a parent’s', () => {
    const files = storyAndComponentFiles(REPO);
    expect([...files.keys()].filter((p) => p.startsWith('packages/ui/src/components/')).length).toBeGreaterThan(40);
    expect(componentsNoStoryDraws(files)).toEqual([]);
  });
});
