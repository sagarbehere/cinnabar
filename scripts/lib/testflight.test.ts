import { describe, expect, it } from 'vitest';
import { IPA_DIR, altoolArgs, iosBuildArgs, theIpa, uploadKeys } from './testflight';
import { deployProblem } from './deploy-web';

describe('ADR 207 unit 6: npm run testflight', () => {
  const env = {
    APPLE_DEVELOPMENT_TEAM: 'TEAM123',
    APP_STORE_CONNECT_KEY_ID: 'KEY456',
    APP_STORE_CONNECT_ISSUER_ID: 'issuer-789',
  };

  it('takes the team and the API key from the environment, and names each that is missing', () => {
    expect(uploadKeys(env, '/home/a')).toEqual({
      team: 'TEAM123',
      keyId: 'KEY456',
      issuer: 'issuer-789',
      keyPath: '/home/a/.appstoreconnect/private_keys/AuthKey_KEY456.p8',
    });
    expect(uploadKeys({ ...env, APP_STORE_CONNECT_KEY_ID: ' ' }, '/home/a')).toEqual({
      problem: expect.stringMatching(/^Set APP_STORE_CONNECT_KEY_ID first/),
    });
    expect(uploadKeys({}, '/home/a')).toEqual({
      problem: expect.stringContaining(
        'APPLE_DEVELOPMENT_TEAM (the team id), APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID',
      ),
    });
  });

  it('builds for App Store Connect with the build-time config, the web view inspectable only when asked (ADR 232 decision 6), and uploads the one IPA with the key', () => {
    const config = { bundle: { iOS: { bundleVersion: '12' } } };
    const head = ['tauri', 'ios', 'build', '--export-method', 'app-store-connect', '--ci'];
    expect(iosBuildArgs(config, { inspectable: false })).toEqual([...head, '--config', JSON.stringify(config)]);
    expect(iosBuildArgs(config, { inspectable: true })).toEqual([
      ...head,
      '--features',
      'inspectable',
      '--config',
      JSON.stringify(config),
    ]);
    expect(theIpa(['Cinnabar.ipa', 'ExportOptions.plist'])).toEqual({ ipa: `${IPA_DIR}/Cinnabar.ipa` });
    expect(theIpa(['ExportOptions.plist'])).toEqual({ problem: expect.stringContaining('found none') });
    expect(theIpa(['a.ipa', 'b.ipa'])).toEqual({ problem: expect.stringContaining('found a.ipa, b.ipa') });
    const keys = { team: 'TEAM123', keyId: 'KEY456', issuer: 'issuer-789', keyPath: '/home/a/AuthKey_KEY456.p8' };
    expect(altoolArgs('/x/Cinnabar.ipa', keys)).toEqual([
      'altool',
      '--upload-package',
      '/x/Cinnabar.ipa',
      '--api-key',
      'KEY456',
      '--api-issuer',
      'issuer-789',
      '--wait',
    ]);
  });

  it('refuses what a deploy refuses, naming the iOS app', () => {
    expect(deployProblem({ branch: 'main', status: '', headPushed: false }, 'the iOS app')).toMatch(
      /HEAD isn’t pushed/,
    );
    expect(deployProblem({ branch: 'topic', status: '', headPushed: true }, 'the iOS app')).toMatch(
      /the iOS app is deployed from main only/,
    );
  });
});
