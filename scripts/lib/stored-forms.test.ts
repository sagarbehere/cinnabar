import { describe, expect, it } from 'vitest';
import {
  markTagProblem,
  storedFormOwners,
  storedFormsProblem,
  storedFormsSince,
  syncedColumns,
  type GitReaders,
} from './stored-forms';

describe('ADR 253 decision 3, ADR 254 decision 3: what the commits since a release may write', () => {
  it('the synced columns of a snapshot, a local table’s left out (it never syncs)', () => {
    const snapshot = JSON.stringify({
      task: { title: 'text' },
      view: { name: 'text' },
      _agent_done: { bytes: 'integer' },
    });
    expect(syncedColumns(snapshot)).toEqual(['task.title', 'view.name']);
  });

  it('owners of stored forms: storage’s schema, core’s repairs, a module exporting a write check; never a test', () => {
    const owners = storedFormOwners([
      { path: 'packages/storage/src/schema.ts', text: '' },
      { path: 'packages/core/src/repairs/keys.ts', text: '' },
      { path: 'packages/core/src/settings.ts', text: 'export function settingProblem(v: unknown) {}' },
      { path: 'packages/filter/src/literals.ts', text: 'export const tagProblem = (t: string) => null;' },
      { path: 'packages/core/src/plural.ts', text: 'export const plural = () => 1;' },
      { path: 'packages/core/src/settings.test.ts', text: 'export function settingProblem() {}' },
      { path: 'apps/agent/src/serve.ts', text: 'export function portProblem() {}' },
      { path: 'packages/core/src/gone.ts', text: null }, // deleted since
    ]);
    expect(owners).toEqual([
      'packages/storage/src/schema.ts',
      'packages/core/src/repairs/keys.ts',
      'packages/core/src/settings.ts',
      'packages/filter/src/literals.ts',
    ]);
  });

  it('a new synced column is refused outright; a changed owner of stored forms needs the person’s reason', () => {
    const base = {
      tag: 'v0.11.0',
      newColumns: [],
      owners: [],
      reason: undefined,
      retry: 'deploy with --stored-forms-checked',
    };
    expect(storedFormsProblem(base)).toBeNull();
    expect(storedFormsProblem({ ...base, newColumns: ['task.mood'] })).toContain('task.mood');
    expect(storedFormsProblem({ ...base, newColumns: ['task.mood'], reason: 'checked' })).toContain('task.mood');
    expect(storedFormsProblem({ ...base, owners: ['packages/core/src/settings.ts'] })).toContain(
      '--stored-forms-checked',
    );
    expect(storedFormsProblem({ ...base, owners: ['packages/core/src/settings.ts'], reason: '  ' })).not.toBeNull();
    expect(
      storedFormsProblem({ ...base, owners: ['packages/core/src/settings.ts'], reason: 'no new form' }),
    ).toBeNull();
  });

  it('ADR 254 decision 3: a new synced column is judged from the tag, never from a later commit checked; owners from that commit', () => {
    const snapshot = (columns: Record<string, string>) => JSON.stringify({ task: columns });
    const files: Record<string, Record<string, string>> = {
      tag: { 'packages/storage/src/schema.snapshot.json': snapshot({ title: 'text' }) },
      checked: { 'packages/storage/src/schema.snapshot.json': snapshot({ title: 'text', mood: 'text' }) },
      head: {
        'packages/storage/src/schema.snapshot.json': snapshot({ title: 'text', mood: 'text' }),
        'packages/core/src/settings.ts': 'export function settingProblem() {}',
      },
    };
    const changed: Record<string, string[]> = {
      'tag..head': ['packages/storage/src/schema.snapshot.json', 'packages/core/src/settings.ts'],
      'checked..head': ['packages/core/src/settings.ts'],
    };
    const git: GitReaders = {
      fileAt: (rev, path) => files[rev]?.[path] ?? null,
      changed: (from, to) => changed[`${from}..${to}`] ?? [],
    };
    expect(storedFormsSince({ tag: 'tag', since: 'checked', head: 'head' }, git)).toEqual({
      newColumns: ['task.mood'], // added between the tag and the checked commit: still new to the tag
      owners: ['packages/core/src/settings.ts'],
    });
    expect(() => storedFormsSince({ tag: 'none', since: 'none', head: 'head' }, git)).toThrow('none has no');
  });
});

describe('ADR 254: the mark’s app tag, resolved one way by every release tool', () => {
  it('a tag in this clone is diffed against', () => {
    expect(markTagProblem('v0.12.0', { inClone: true, onGitHub: false })).toBeNull();
  });

  it('a tag GitHub lists but this clone lacks: fetch the tags', () => {
    expect(markTagProblem('v0.12.0', { inClone: false, onGitHub: true })).toBe(
      "v0.12.0 isn't in this clone: git fetch --tags, then run again.",
    );
  });

  it('a tag GitHub doesn’t list either: the Mac release isn’t published yet, which comes first', () => {
    expect(markTagProblem('v0.12.0', { inClone: false, onGitHub: false })).toBe(
      "v0.12.0 isn't published yet: publish the Mac release first (npm run release:mac -- --publish; ADR 254 decision 1).",
    );
  });

  it('GitHub not asked: both, in one sentence', () => {
    expect(markTagProblem('v0.12.0', { inClone: false })).toBe(
      "v0.12.0 isn't in this clone: git fetch --tags; if it isn't published yet, publish the Mac release first (npm run release:mac -- --publish; ADR 254 decision 1).",
    );
  });
});
