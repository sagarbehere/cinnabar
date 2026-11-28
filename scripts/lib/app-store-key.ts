/**
 * The App Store Connect API key both Apple scripts use (`npm run testflight` uploads with it, `npm run release:mac`
 * notarizes with it), read from the environment once, with the one variable each script adds: TestFlight's team,
 * the release's signing identity. Never a file in the repo, so a fork uses its own account.
 */
import { join } from 'node:path';

/** Where the key's `.p8` is kept: where altool looks, and what notarytool is given. */
const KEY_DIR = '~/.appstoreconnect/private_keys/';

export interface AppStoreKey {
  keyId: string;
  issuer: string;
  /** The key's `AuthKey_<key id>.p8`. */
  keyPath: string;
}

/** The variable a script adds to the key: its name, how a missing one is named, and where its value is found. */
export interface OwnVariable {
  name: string;
  missing: string;
  where: string;
}

/** The script's own variable and the key, or what is missing, each named. */
export function appStoreConnectKey(
  env: NodeJS.ProcessEnv,
  home: string,
  own: OwnVariable,
): (AppStoreKey & { own: string }) | { problem: string } {
  const read = (name: string) => env[name]?.trim() || null;
  const value = read(own.name);
  const keyId = read('APP_STORE_CONNECT_KEY_ID');
  const issuer = read('APP_STORE_CONNECT_ISSUER_ID');
  const missing = [
    !value && own.missing,
    !keyId && 'APP_STORE_CONNECT_KEY_ID',
    !issuer && 'APP_STORE_CONNECT_ISSUER_ID',
  ];
  if (!value || !keyId || !issuer)
    return {
      problem: `Set ${missing.filter(Boolean).join(', ')} first: ${own.where}, and an App Store Connect API key's id and issuer (App Store Connect → Users and Access → Integrations), its .p8 file in ${KEY_DIR}.`,
    };
  return { own: value, keyId, issuer, keyPath: join(home, '.appstoreconnect/private_keys', `AuthKey_${keyId}.p8`) };
}
