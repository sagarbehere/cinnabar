import { join } from 'node:path';
import { createAppOwner, createOwnerSecret, createRandomBytes, PositiveInt } from '@evolu/common';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_OWNER_BYTES, DEFAULT_PORT, relayGate, relaySettings } from '../../infra/relay/settings';
import { REPO_ROOT } from '../../scripts/lib/paths';

// An owner made as the app makes one (`packages/storage/src/evolu/open.ts`).
const ownerId = () => createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;
const signal = new AbortController().signal;
const json = (path: string) => JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));

describe('the sync relay (ADR 135)', () => {
  it('[SYNC-20] admits only the listed owners, none when none are listed', async () => {
    const [a, b, other] = [ownerId(), ownerId(), ownerId()];
    expect(await relayGate(relaySettings({})).isOwnerAllowed(a, { signal })).toBe(false);
    expect(await relayGate(relaySettings({ CINNABAR_RELAY_OWNERS: '' })).isOwnerAllowed(a, { signal })).toBe(false);
    const gate = relayGate(relaySettings({ CINNABAR_RELAY_OWNERS: ` ${a} ,${b},` }));
    expect(await gate.isOwnerAllowed(a, { signal })).toBe(true);
    expect(await gate.isOwnerAllowed(b, { signal })).toBe(true);
    expect(await gate.isOwnerAllowed(other, { signal })).toBe(false);
  });

  it('[SYNC-20] stops on an owner id that does not read, rather than refusing that owner silently', () => {
    expect(() => relaySettings({ CINNABAR_RELAY_OWNERS: `${ownerId()},not-an-owner` })).toThrow(
      'CINNABAR_RELAY_OWNERS: not an owner id: not-an-owner',
    );
  });

  it('[SYNC-20] takes a write only while the owner stays within its quota', async () => {
    const id = ownerId();
    expect(relaySettings({}).maxOwnerBytes).toBe(DEFAULT_MAX_OWNER_BYTES);
    const gate = relayGate(relaySettings({ CINNABAR_RELAY_OWNERS: id, CINNABAR_RELAY_MAX_OWNER_BYTES: '5000' }));
    expect(await gate.isOwnerWithinQuota(id, PositiveInt.orThrow(5000))).toBe(true);
    expect(await gate.isOwnerWithinQuota(id, PositiveInt.orThrow(5001))).toBe(false);
    for (const raw of ['0', '-1', '10MB', '1.5'])
      expect(() => relaySettings({ CINNABAR_RELAY_MAX_OWNER_BYTES: raw })).toThrow(/whole number/);
  });

  it('[SYNC-20] listens on its port, and stops on one that does not read', () => {
    expect(relaySettings({}).port).toBe(DEFAULT_PORT);
    expect(relaySettings({ CINNABAR_RELAY_PORT: '4999' }).port).toBe(4999);
    for (const raw of ['0', '65536', 'x'])
      expect(() => relaySettings({ CINNABAR_RELAY_PORT: raw })).toThrow(/CINNABAR_RELAY_PORT/);
  });

  it('[SYNC-10] speaks the app’s protocol: the relay pins the app’s @evolu/common, and its @evolu/nodejs takes it', () => {
    const app = json('packages/storage/package.json').dependencies['@evolu/common'];
    const relay = json('infra/relay/package.json').dependencies['@evolu/common'];
    const lock = json('infra/relay/package-lock.json').packages;
    expect(relay).toBe(app);
    expect(json('package.json').devDependencies['@evolu/common'], "the root's pin, the app's too").toBe(app);
    expect(lock['node_modules/@evolu/common'].version).toBe(app);
    // The app's Node replica (packages/storage's `node.ts`) runs the relay's @evolu/nodejs, on the same SQLite core.
    expect(json('packages/storage/package.json').dependencies['@evolu/nodejs']).toBe(
      json('infra/relay/package.json').dependencies['@evolu/nodejs'],
    );
    // The relay library's own range for @evolu/common (^X.Y.Z) takes the app's version.
    const range = lock['node_modules/@evolu/nodejs'].peerDependencies['@evolu/common'];
    const [major, minor, patch] = (/^\^(\d+)\.(\d+)\.(\d+)$/.exec(range) ?? []).slice(1).map(Number);
    const [am, an, ap] = String(app).split('.').map(Number);
    expect(am, `${range} takes ${app}`).toBe(major);
    expect(an! > minor! || (an === minor && ap! >= patch!), `${range} takes ${app}`).toBe(true);
  });

  it('[SYNC-10] the sync tests run on the relay that ships: infra/relay’s install is its pinned @evolu/nodejs and @evolu/common (ADR 162)', () => {
    const pinned = json('infra/relay/package.json').dependencies;
    for (const name of ['@evolu/nodejs', '@evolu/common']) {
      expect(json(`infra/relay/node_modules/${name}/package.json`).version, `${name}: run npm ci in infra/relay`).toBe(
        pinned[name],
      );
    }
  });

  it('[SYNC-10] the relay runs the `ws` its override names, not the older one @evolu/nodejs pins, whose holes let a client crash it', () => {
    const { ws } = json('infra/relay/package.json').overrides;
    expect(json('infra/relay/package-lock.json').packages['node_modules/ws'].version).toBe(ws);
    expect(json('infra/relay/node_modules/ws/package.json').version, 'run npm ci in infra/relay').toBe(ws);
    // The root installs @evolu/nodejs too (packages/storage's Node replica): its override leaves that one `ws` alone.
    const root = Object.entries<{ version: string }>(json('package-lock.json').packages);
    expect(root.filter(([path]) => path.endsWith('node_modules/ws')).map(([, p]) => p.version)).toEqual([ws]);
  });
});
