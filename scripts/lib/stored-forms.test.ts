import { describe, expect, it } from 'vitest';
import { storedFormOwners, storedFormsProblem, syncedColumns } from './stored-forms';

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
});
