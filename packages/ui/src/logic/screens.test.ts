import { describe, expect, it } from 'vitest';
import { helpPages } from './screens';

describe('Help’s pages', () => {
  it('[UI-60] [UI-86] [UI-116] [UI-117] in order: the shortcuts where a keyboard may come, Diagnostics where the log is written, About last everywhere', () => {
    const keys = (o: { shortcuts: boolean; diagnostics: boolean }) => helpPages(o).map(([k]) => k);
    expect(keys({ shortcuts: true, diagnostics: false })).toEqual(['creating', 'syntax', 'keys', 'about']); // the Mac, a browser
    expect(keys({ shortcuts: true, diagnostics: true })).toEqual([
      'creating',
      'syntax',
      'keys',
      'diagnostics',
      'about',
    ]); // the iPad
    expect(keys({ shortcuts: false, diagnostics: true })).toEqual(['creating', 'syntax', 'diagnostics', 'about']); // the iPhone
    expect(helpPages({ shortcuts: false, diagnostics: false }).at(-1)).toEqual(['about', 'About']);
  });
});
