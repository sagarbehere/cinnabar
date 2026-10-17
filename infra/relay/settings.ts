// The relay's settings (ADR 135, [SYNC-20]): which owners it admits, and how much each may store. Read from the
// service's environment (`/etc/cinnabar-relay/env`). A setting that doesn't read stops the relay with its reason,
// never a silent default: a typo in an owner id would otherwise refuse that owner without saying why.
import { OwnerId } from '@evolu/common';

export interface RelaySettings {
  /** The owners the relay admits; none listed, none admitted. */
  readonly owners: ReadonlySet<string>;
  /** The most one owner may store, in bytes. */
  readonly maxOwnerBytes: number;
}

export const DEFAULT_MAX_OWNER_BYTES = 100 * 1024 * 1024;

/** The settings in `env`, or an error naming each one that doesn't read. */
export function relaySettings(env: Readonly<Record<string, string | undefined>>): RelaySettings {
  const ids = (env.CINNABAR_RELAY_OWNERS ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
  const bad = ids.filter((id) => !OwnerId.is(id));
  if (bad.length) throw new Error(`CINNABAR_RELAY_OWNERS: not an owner id: ${bad.join(', ')}`);
  const raw = (env.CINNABAR_RELAY_MAX_OWNER_BYTES ?? '').trim();
  if (raw !== '' && !/^[1-9]\d*$/.test(raw)) throw new Error(`CINNABAR_RELAY_MAX_OWNER_BYTES must be a positive whole number of bytes, not "${raw}"`);
  return { owners: new Set(ids), maxOwnerBytes: raw === '' ? DEFAULT_MAX_OWNER_BYTES : Number(raw) };
}
