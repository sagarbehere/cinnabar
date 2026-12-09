import { describe, expect, it } from 'vitest';
import {
  feedCheckProblem,
  feedForwardLine,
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

describe('[AGENT-46] the website’s forward of the feed, and its check', () => {
  const address = 'https://example.org/agent/latest.json';

  it('the line to write names the release, as the website’s other forwards are written', () => {
    expect(feedForwardLine('https://github.com/someone/cinnabar', '0.2.0')).toBe(
      '/agent/latest.json   https://github.com/someone/cinnabar/releases/download/agent-v0.2.0/agent-latest.json   302',
    );
  });

  it('passes once the address answers the release’s version', () => {
    expect(feedCheckProblem(address, { status: 200, text: '{"version":"0.2.0"}\n' }, '0.2.0')).toBeNull();
  });

  it.each([
    [{ status: 200, text: '{"version":"0.1.0"}' }, `${address} still answers 0.1.0, not 0.2.0.`],
    [{ status: 404, text: 'Not Found' }, `${address} answered 404.`],
    [{ status: 200, text: '<!doctype html>' }, `${address} answered something that isn't the agent's feed.`],
    [{ error: 'getaddrinfo ENOTFOUND example.org' }, `${address} gave no answer: getaddrinfo ENOTFOUND example.org.`],
  ])('refuses %j, saying what it answered', (answer, words) => {
    expect(feedCheckProblem(address, answer, '0.2.0')).toBe(words);
  });
});
