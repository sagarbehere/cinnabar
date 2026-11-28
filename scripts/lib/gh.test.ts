import { describe, expect, it } from 'vitest';
import { ghRead, releaseState, type GhRun } from './gh';

const answers = (r: GhRun) => () => r;

describe('gh, run so a failure never reads as an empty answer', () => {
  it('gives the answer, and throws on any failure with what gh said', () => {
    expect(ghRead(['release', 'list'], answers({ status: 0, stdout: 'v0.9.0\n', stderr: '' }))).toBe('v0.9.0\n');
    expect(() =>
      ghRead(['release', 'list'], answers({ status: 4, stdout: '', stderr: 'gh auth login: not logged in' })),
    ).toThrow('gh release list failed (4): gh auth login: not logged in');
  });

  it('a release not made yet is null; signed out, offline or a renamed repository throws', () => {
    const view = ['release', 'view', 'v0.9.1'];
    expect(releaseState(view, answers({ status: 0, stdout: 'true\n', stderr: '' }))).toBe('true\n');
    expect(releaseState(view, answers({ status: 1, stdout: '', stderr: 'release not found\n' }))).toBeNull();
    for (const stderr of [
      'To get started with GitHub CLI, please run:  gh auth login',
      'error connecting to api.github.com',
      'GraphQL: Could not resolve to a Repository with the name',
    ])
      expect(() => releaseState(view, answers({ status: 1, stdout: '', stderr })), stderr).toThrow('failed (1)');
  });
});
