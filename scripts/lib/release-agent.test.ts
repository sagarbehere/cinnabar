import { describe, expect, it } from 'vitest';
import {
  feedCheckProblem,
  feedForwardLine,
  agentReleaseFiles,
  agentReleaseNotes,
  appTagProblem,
} from './release-agent';
import { macSigningSteps } from './agent-package';

describe('[AGENT-42] ADR 253 decisions 2 and 3: npm run release:agent', () => {
  it('[AGENT-42] a release holds every target’s download and SHA256SUMS, named by the agent’s version', () => {
    expect(agentReleaseFiles('0.1.0')).toEqual([
      'cinnabar-agent-0.1.0-darwin-arm64.tar.gz',
      'cinnabar-agent-0.1.0-linux-x64.tar.gz',
      'cinnabar-agent-0.1.0-linux-arm64.tar.gz',
      'SHA256SUMS',
    ]);
  });

  it('[AGENT-42] its notes: the changes, the earliest app it works with, and the person’s reason when one was given', () => {
    expect(agentReleaseNotes({ section: '### Added\n- x', appVersion: '0.11.0', reason: undefined })).toBe(
      '### Added\n- x\n\nWorks with Cinnabar 0.11.0 and later.',
    );
    expect(agentReleaseNotes({ section: 's', appVersion: '0.11.0', reason: 'only the view reader moved' })).toContain(
      'Stored forms checked against 0.11.0: only the view reader moved',
    );
  });

  it('[AGENT-42] [AGENT-43] a Mac download’s SQLite and service app: signed, checked strictly, zipped together, notarized, the app stapled, then assessed, in that order', () => {
    const keys = { identity: 'Dev ID', keyId: 'K', issuer: 'I', keyPath: '/k.p8' };
    const app = '/s/d/Cinnabar Agent.app';
    const steps = macSigningSteps({ sqlite: '/s/d/evolu.node', app, notarizing: '/s/n', zip: '/s/n.zip' }, keys);
    expect(steps.map(([c, a]) => `${c} ${a.join(' ')}`)).toEqual([
      `xattr -cr ${app}`, // codesign refuses a bundle carrying extended attributes
      'codesign --force --options runtime --timestamp --sign Dev ID /s/d/evolu.node',
      `codesign --force --options runtime --timestamp --sign Dev ID ${app}`,
      'codesign --verify --strict --verbose=2 /s/d/evolu.node',
      `codesign --verify --strict --verbose=2 ${app}`,
      'ditto /s/d/evolu.node /s/n/evolu.node',
      `ditto ${app} /s/n/Cinnabar Agent.app`,
      'ditto -c -k --keepParent /s/n /s/n.zip', // one submission for both
      'xcrun notarytool submit /s/n.zip --key /k.p8 --key-id K --issuer I --wait',
      `xcrun stapler staple ${app}`, // the copy in the zip was notarized: the ticket is the same signature's
      'spctl --assess --type open --context context:primary-signature --verbose /s/d/evolu.node',
      `spctl --assess --type execute --verbose ${app}`,
    ]);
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
    [{ error: 'TypeError ← Error (ENOTFOUND)' }, `${address} gave no answer: TypeError ← Error (ENOTFOUND).`],
  ])('refuses %j, saying what it answered', (answer, words) => {
    expect(feedCheckProblem(address, answer, '0.2.0')).toBe(words);
  });
});

describe('ADR 254: the app version an agent release is checked against', () => {
  it('a tag in this clone is diffed against', () => {
    expect(appTagProblem('v0.12.0', { inClone: true, onGitHub: true })).toBeNull();
  });

  it('a tag GitHub lists but this clone lacks: fetch the tags', () => {
    expect(appTagProblem('v0.12.0', { inClone: false, onGitHub: true })).toBe(
      "v0.12.0 isn't in this clone: git fetch --tags, then run again.",
    );
  });

  it('a tag GitHub doesn’t list either: the Mac release isn’t published yet, which comes first', () => {
    expect(appTagProblem('v0.12.0', { inClone: false, onGitHub: false })).toContain(
      "v0.12.0 isn't published yet: publish the Mac release first",
    );
  });
});
