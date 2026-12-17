// [AGENT-42] ADR 253 decisions 2 and 3: what an agent release holds, and the gate it passes before it goes out.
import { describe, expect, it } from 'vitest';
import { agentReleaseFiles, agentReleaseNotes, checkedAgainst, formsReason } from '../../scripts/lib/release-agent';
import { AGENT_RELEASE, publishProblem, publishRelease, type ReleaseGh } from '../../scripts/lib/release-mac';
import { dataCheckProblem } from '../../scripts/lib/runbook-records';
import { storedFormsProblem } from '../../scripts/lib/stored-forms';

/** `gh` as a test sees it: each call recorded, a release not made yet, GitHub's latest the app's. */
const recordingGh = (latest = 'v0.11.0') => {
  const calls: string[][] = [];
  const gh: ReleaseGh = {
    read: (args) => (calls.push([...args]), latest),
    run: (args) => void calls.push([...args]),
    state: (args) => (calls.push([...args]), null),
  };
  return { gh, calls };
};

describe('[AGENT-42] an agent release', () => {
  it('[AGENT-42] [AGENT-46] holds every target’s download, SHA256SUMS and the feed, named by the agent’s version', () => {
    expect(agentReleaseFiles('0.1.0')).toEqual([
      'cinnabar-agent-0.1.0-darwin-arm64.tar.gz',
      'cinnabar-agent-0.1.0-linux-x64.tar.gz',
      'cinnabar-agent-0.1.0-linux-arm64.tar.gz',
      'SHA256SUMS',
      'agent-latest.json',
    ]);
  });

  it('[AGENT-42] [AGENT-46] publishes exactly its files, the feed among them, never as GitHub’s latest', () => {
    const { gh, calls } = recordingGh();
    const files = agentReleaseFiles('0.2.0');
    publishRelease({ kind: AGENT_RELEASE, version: '0.2.0', files, notes: () => 'n', commit: 'abc' }, gh);
    const create = calls.find((c) => c[1] === 'create')!;
    expect(create.slice(3, 3 + files.length)).toEqual(files);
    expect(create[3 + files.length]).toBe('--target');
    expect(calls.at(-2)).toEqual(['release', 'edit', 'agent-v0.2.0', '--draft=false', '--latest=false']);
  });

  it('[AGENT-42] is refused when GitHub’s latest release isn’t the app’s once it is out', () => {
    const { gh } = recordingGh('agent-v0.2.0');
    const o = { kind: AGENT_RELEASE, version: '0.2.0', files: [], notes: () => 'n', commit: 'abc' };
    expect(() => publishRelease(o, gh)).toThrow("GitHub's latest release is now agent-v0.2.0, not the app's");
  });

  it('[AGENT-42] its notes: the changes, the earliest app it works with, and the person’s reason when one was given', () => {
    expect(agentReleaseNotes({ section: '### Added\n- x', appVersion: '0.11.0', reason: undefined })).toBe(
      '### Added\n- x\n\nWorks with Cinnabar 0.11.0 and later.',
    );
    expect(agentReleaseNotes({ section: 's', appVersion: '0.11.0', reason: 'only the view reader moved' })).toContain(
      'Stored forms checked against 0.11.0: only the view reader moved',
    );
  });
});

describe('[AGENT-42] the gate an agent release passes (ADR 253 decision 3, ADR 254)', () => {
  it('[AGENT-42] no stored form the marked app can’t read: a new synced column refused, a changed owner only with a reason', () => {
    const base = { tag: 'v0.11.0', newColumns: [], owners: [], reason: undefined, retry: 'build with it' };
    const owners = ['packages/core/src/settings.ts'];
    expect(storedFormsProblem(base)).toBeNull();
    expect(storedFormsProblem({ ...base, newColumns: ['task.mood'], reason: 'checked' })).toContain('task.mood');
    expect(storedFormsProblem({ ...base, owners })).toContain('build with it');
    expect(storedFormsProblem({ ...base, owners, reason: 'no new form' })).toBeNull();
  });

  it('[AGENT-42] the person’s reason is read as every tool reads it: given empty, refused; kept by the build for publishing', () => {
    expect(formsReason({ publishing: false, argv: [], kept: null })).toBeUndefined();
    expect(formsReason({ publishing: false, argv: ['--stored-forms-checked', ' no new form '], kept: null })).toBe(
      'no new form',
    );
    for (const argv of [['--stored-forms-checked'], ['--stored-forms-checked', '  ']])
      expect(() => formsReason({ publishing: false, argv, kept: null }), argv.join(' ')).toThrow(
        'Say what you checked',
      );
    expect(formsReason({ publishing: true, argv: [], kept: 'no new form' })).toBe('no new form');
    expect(formsReason({ publishing: true, argv: [], kept: '' })).toBeUndefined();
    expect(() => formsReason({ publishing: true, argv: ['--stored-forms-checked', 'x'], kept: null })).toThrow(
      'is given to the build',
    );
  });

  it('[AGENT-42] checked against the marked app version at the build, and against the one the build kept at publishing', () => {
    expect(checkedAgainst({ publishing: false, kept: '0.10.0', marked: '0.11.0' })).toBe('0.11.0');
    expect(checkedAgainst({ publishing: true, kept: '0.10.0', marked: '0.11.0' })).toBe('0.10.0');
    expect(() => checkedAgainst({ publishing: false, kept: null, marked: null })).toThrow(
      'No native app version is marked',
    );
    expect(() => checkedAgainst({ publishing: true, kept: null, marked: '0.11.0' })).toThrow('build again');
  });

  it('[AGENT-42] published only with its own data check recorded', () => {
    expect(dataCheckProblem('- Agent 0.1.0: data check passed 2026-12-20', '0.1.0', AGENT_RELEASE, null)).toBeNull();
    expect(dataCheckProblem('- Mac 0.1.0: data check passed', '0.1.0', AGENT_RELEASE, null)).toContain(
      'Agent releases',
    );
  });

  it('[AGENT-42] every download from one commit: code changed since the build is refused', () => {
    const later = {
      builtFrom: 'abc1234def',
      isAncestor: true,
      pathsSince: ['apps/agent/src/serve.ts'],
      built: { dir: 'dist/agent-release', command: 'npm run release:agent' },
      laterCode: AGENT_RELEASE.laterCode,
    };
    expect(AGENT_RELEASE.laterCode).toBe('refused');
    expect(publishProblem(later)).toContain('Code changed since the build');
    expect(publishProblem({ ...later, pathsSince: ['docs/runbooks.md'] })).toBeNull();
  });
});
