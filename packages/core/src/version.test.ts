import { describe, expect, it } from 'vitest';
import { APP_VERSION, versionText } from './app-info';

describe('which build this is (ADR 150, ADR 235)', () => {
  it('[UI-82] [UI-117] the version, the build’s commit count and short hash; “modified” after a build with uncommitted changes; “Development” with none', () => {
    expect(versionText(APP_VERSION, { kind: 'commit', count: 2277, hash: '4a56da2', modified: false })).toBe(
      `Version ${APP_VERSION} · Build 2277 (4a56da2)`,
    );
    expect(versionText(APP_VERSION, { kind: 'commit', count: 2277, hash: '4a56da2', modified: true })).toBe(
      `Version ${APP_VERSION} · Build 2277 (4a56da2 · modified)`,
    );
    expect(versionText(APP_VERSION, null)).toBe(`Version ${APP_VERSION} · Development`);
  });

  it('[UI-82] a packager’s name as it is; “unknown build” from a source tree without git', () => {
    expect(versionText(APP_VERSION, { kind: 'named', name: '1.2.0' })).toBe('1.2.0');
    expect(versionText(APP_VERSION, { kind: 'unknown' })).toBe(`Version ${APP_VERSION} · unknown build`);
  });

  it('[UI-117] ADR 235 decision 1: the version is semantic versioning’s form', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
