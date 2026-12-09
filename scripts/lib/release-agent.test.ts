import { describe, expect, it } from 'vitest';
import {
  agentReleaseFiles,
  agentReleaseNotes,
  storedFormOwners,
  storedFormsProblem,
  syncedColumns,
} from './release-agent';
import { macSigningSteps } from './agent-package';
import { AGENT_RELEASE, dataCheckProblem } from './release-mac';

describe('[AGENT-42] ADR 253 decisions 2 and 3: npm run release:agent', () => {
  it('[AGENT-42] a release holds every target’s download and SHA256SUMS, named by the agent’s version', () => {
    expect(agentReleaseFiles('0.1.0')).toEqual([
      'cinnabar-agent-0.1.0-darwin-arm64.tar.gz',
      'cinnabar-agent-0.1.0-linux-x64.tar.gz',
      'cinnabar-agent-0.1.0-linux-arm64.tar.gz',
      'SHA256SUMS',
    ]);
  });

  it('[AGENT-42] the synced columns of a snapshot, a local table’s left out (it never syncs)', () => {
    const snapshot = JSON.stringify({
      task: { title: 'text' },
      view: { name: 'text' },
      _agent_done: { bytes: 'integer' },
    });
    expect(syncedColumns(snapshot)).toEqual(['task.title', 'view.name']);
  });

  it('[AGENT-42] owners of stored forms: storage’s schema, core’s repairs, a module exporting a write check; never a test', () => {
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

  it('[AGENT-42] a new synced column is refused outright; a changed owner of stored forms needs the person’s reason', () => {
    const base = { appTag: 'v0.11.0', newColumns: [], owners: [], reason: undefined };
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

  it('[AGENT-42] its notes: the changes, the earliest app it works with, and the person’s reason when one was given', () => {
    expect(agentReleaseNotes({ section: '### Added\n- x', appVersion: '0.11.0', reason: undefined })).toBe(
      '### Added\n- x\n\nWorks with Cinnabar 0.11.0 and later.',
    );
    expect(agentReleaseNotes({ section: 's', appVersion: '0.11.0', reason: 'only the view reader moved' })).toContain(
      'Stored forms checked against 0.11.0: only the view reader moved',
    );
  });

  it('[AGENT-42] a release is published only with its data check recorded', () => {
    expect(dataCheckProblem('- Agent 0.1.0: data check passed 2026-12-20, the Mac', '0.1.0', AGENT_RELEASE)).toBeNull();
    expect(dataCheckProblem('- Mac 0.1.0: data check passed', '0.1.0', AGENT_RELEASE)).toContain('Agent releases');
  });

  it('[AGENT-42] a Mac download’s SQLite: signed, its signature checked strictly, zipped, notarized, then assessed, in that order', () => {
    const keys = { identity: 'Dev ID', keyId: 'K', issuerId: 'I', keyPath: '/k.p8' } as never;
    const steps = macSigningSteps('/s/sqlite.node', '/s/n.zip', keys);
    expect(steps.map(([c, a]) => `${c} ${a[0]}`)).toEqual([
      'codesign --force',
      'codesign --verify',
      'ditto -c',
      'xcrun notarytool',
      'spctl --assess',
    ]);
    expect(steps[1]![1]).toEqual(['--verify', '--strict', '--verbose=2', '/s/sqlite.node']);
  });
});
