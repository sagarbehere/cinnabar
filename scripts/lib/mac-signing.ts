// ADR 219 decision 9, [AGENT-42]: how a release signs, checks and notarizes what it ships, the Mac app's disk image and
// the agent's Mac download alike, given the keys `releaseKeys` (`release.ts`) read. Apart from the release's other
// steps, so the modules that make a download import only this of releasing.
import type { AppStoreKey } from './app-store-key';

/** The keys a release signs and notarizes with. */
export interface ReleaseKeys extends AppStoreKey {
  /** The Developer ID Application identity's name, as the keychain lists it. */
  identity: string;
}

/**
 * Tauri signs the disk image itself, with the same identity (`codesign` then refuses a second signature): its
 * signature is checked here, strictly, before it goes to notarization.
 */
export const verifyArgs = (dmg: string): string[] => ['--verify', '--strict', '--verbose=2', dmg];

/** A file notarized with the API key; `notarytool` waits for Apple's answer. */
export const notarizeArgs = (dmg: string, keys: ReleaseKeys): string[] => [
  'notarytool',
  'submit',
  dmg,
  '--key',
  keys.keyPath,
  '--key-id',
  keys.keyId,
  '--issuer',
  keys.issuer,
  '--wait',
];

/** Gatekeeper's own check of the stapled disk image: what a Mac that downloaded it will decide. */
export const gatekeeperArgs = (dmg: string): string[] => [
  '--assess',
  '--type',
  'open',
  '--context',
  'context:primary-signature',
  '--verbose',
  dmg,
];
