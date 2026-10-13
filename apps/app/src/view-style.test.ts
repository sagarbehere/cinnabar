import { describe, expect, it } from 'vitest';
import { BUILTIN_VIEWS } from '@cinnabar/core';
import { BUILTIN_STYLE, viewIcon } from './view-style';

describe('a view’s look (R-12)', () => {
  it('[VIEW-01] each built-in view shows the icon its row holds, and has a style', () => {
    for (const seed of BUILTIN_VIEWS) {
      expect(viewIcon(seed.icon)).toBe(seed.icon);
      expect(BUILTIN_STYLE[seed.key]).toBeDefined();
    }
  });

  it('[VIEW-05] a pinned task’s view shows `project`; no icon, or one the app doesn’t draw, shows the filter icon', () => {
    expect(viewIcon('project')).toBe('project');
    expect(viewIcon(null)).toBe('filter');
    expect(viewIcon('rocket')).toBe('filter');
  });
});
