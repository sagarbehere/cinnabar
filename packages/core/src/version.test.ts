import { describe, expect, it } from 'vitest';
import { versionText } from './app-info';

describe('the version line (ADR 150)', () => {
  it('[UI-82] the commit’s date and short hash; “modified” after a build with uncommitted changes; “development” with none', () => {
    expect(versionText({ date: '2026-10-19', hash: '4a56da2', modified: false })).toBe('2026-10-19 · 4a56da2');
    expect(versionText({ date: '2026-10-19', hash: '4a56da2', modified: true })).toBe('2026-10-19 · 4a56da2 · modified');
    expect(versionText(null)).toBe('development');
  });
});
