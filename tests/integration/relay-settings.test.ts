import { createAppOwner, createOwnerSecret, createRandomBytes } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_OWNER_BYTES, relaySettings } from '../../infra/relay/settings';

// An owner made as the app makes one (`packages/storage/src/evolu/open.ts`).
const ownerId = () => createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;

describe('the relay on the VPS (ADR 135)', () => {
  it('[SYNC-20] admits only the listed owners, none when none are listed', () => {
    const [a, b] = [ownerId(), ownerId()];
    expect(relaySettings({}).owners.size).toBe(0);
    expect(relaySettings({ CINNABAR_RELAY_OWNERS: '' }).owners.size).toBe(0);
    const s = relaySettings({ CINNABAR_RELAY_OWNERS: ` ${a} ,${b},` });
    expect([...s.owners]).toEqual([a, b]);
    expect(s.owners.has(ownerId())).toBe(false);
  });

  it('[SYNC-20] stops on an owner id that does not read, rather than refusing that owner silently', () => {
    expect(() => relaySettings({ CINNABAR_RELAY_OWNERS: `${ownerId()},not-an-owner` })).toThrow('CINNABAR_RELAY_OWNERS: not an owner id: not-an-owner');
  });

  it('[SYNC-20] caps what one owner stores: the default, a set number, and a setting that does not read', () => {
    expect(relaySettings({}).maxOwnerBytes).toBe(DEFAULT_MAX_OWNER_BYTES);
    expect(relaySettings({ CINNABAR_RELAY_MAX_OWNER_BYTES: '5000' }).maxOwnerBytes).toBe(5000);
    for (const raw of ['0', '-1', '10MB', '1.5']) expect(() => relaySettings({ CINNABAR_RELAY_MAX_OWNER_BYTES: raw })).toThrow(/positive whole number/);
  });
});
