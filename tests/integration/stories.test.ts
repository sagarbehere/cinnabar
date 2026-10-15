import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { componentsNoStoryDraws, storyAndComponentFiles } from '../../scripts/test-impact/strict-snapshots';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

describe('the stories (ADR 116)', () => {
  it('[UI-28] every component under packages/ui/src/components is drawn in a story, its own or a parent’s', () => {
    const files = storyAndComponentFiles(REPO);
    expect([...files.keys()].filter((p) => p.startsWith('packages/ui/src/components/')).length).toBeGreaterThan(40);
    expect(componentsNoStoryDraws(files)).toEqual([]);
  });
});
