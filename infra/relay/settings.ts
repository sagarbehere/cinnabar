// The relay's settings and the gate they make (ADR 135, [SYNC-20]): which owners it admits, how much each may store,
// and its port. Read from the service's environment (`/etc/cinnabar-relay/env`). A setting that doesn't read stops the
// relay with its reason, never a silent default: a typo in an owner id would otherwise refuse that owner unexplained.
// relay.ts only wires `relayGate` into `createRelay`, which admits every owner when `isOwnerAllowed` is missing, so the
// gate is built and tested here (review F1 of 62fa687).
import { OwnerId } from '@evolu/common';
import { parseOwnerIdFromOwnerWebSocketTransportUrl, type RelayConfig } from '@evolu/common/local-first';
import type { UpgradeCheck } from './refusals.ts';

export interface RelaySettings {
  /** The owners the relay admits; none listed, none admitted. */
  readonly owners: ReadonlySet<string>;
  /** The most one owner may store, in bytes. */
  readonly maxOwnerBytes: number;
  /** The localhost port the tunnel connects to. */
  readonly port: number;
}

export const DEFAULT_MAX_OWNER_BYTES = 100 * 1024 * 1024;
export const DEFAULT_PORT = 4000;

const positive = (name: string, raw: string | undefined, fallback: number, max = Number.MAX_SAFE_INTEGER): number => {
  const text = (raw ?? '').trim();
  if (text === '') return fallback;
  if (!/^[1-9]\d*$/.test(text) || Number(text) > max)
    throw new Error(`${name} must be a whole number from 1 to ${max}, not "${text}"`);
  return Number(text);
};

/** The settings in `env`, or an error naming the one that doesn't read. */
export function relaySettings(env: Readonly<Record<string, string | undefined>>): RelaySettings {
  const ids = (env.CINNABAR_RELAY_OWNERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  const bad = ids.filter((id) => !OwnerId.is(id));
  if (bad.length) throw new Error(`CINNABAR_RELAY_OWNERS: not an owner id: ${bad.join(', ')}`);
  return {
    owners: new Set(ids),
    maxOwnerBytes: positive(
      'CINNABAR_RELAY_MAX_OWNER_BYTES',
      env.CINNABAR_RELAY_MAX_OWNER_BYTES,
      DEFAULT_MAX_OWNER_BYTES,
    ),
    port: positive('CINNABAR_RELAY_PORT', env.CINNABAR_RELAY_PORT, DEFAULT_PORT, 65535),
  };
}

/** [SYNC-20] Whether the relay admits this owner: the one rule `relayGate` and `upgradeCheck` both ask. */
const admits = (s: RelaySettings, ownerId: string): boolean => s.owners.has(ownerId);

/**
 * What `createRelay` asks before it accepts an owner: only the listed owners connect (checked before the WebSocket
 * upgrade: 401 otherwise), and a write is taken only while the owner's stored total, `requiredBytes` (what it holds
 * with the write), stays within the quota.
 */
export const relayGate = (s: RelaySettings): Required<Pick<RelayConfig, 'isOwnerAllowed' | 'isOwnerWithinQuota'>> => ({
  isOwnerAllowed: (ownerId) => admits(s, ownerId),
  isOwnerWithinQuota: (_ownerId, requiredBytes) => requiredBytes <= s.maxOwnerBytes,
});

/**
 * [SYNC-20] B-15: the gate as `refusals.ts` asks it, before Evolu's handler: 400 for a URL without an owner id (read as
 * Evolu reads it), 401 for an owner not listed, null to let it through.
 */
export const upgradeCheck =
  (s: RelaySettings): UpgradeCheck =>
  (url) => {
    const ownerId = url ? parseOwnerIdFromOwnerWebSocketTransportUrl(url) : null;
    if (!ownerId) return 400;
    return admits(s, ownerId) ? null : 401;
  };
