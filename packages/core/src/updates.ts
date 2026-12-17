// [UI-81] A new version for the person: the web app's, installed and waiting for a reload (ADR 147 decisions 5, 6), or
// the Mac app's release, out and waiting for a download (ADR 219 amendment 2). Its banner's words, whether it shows,
// and how a newer version is told. The service worker's side is the web platform's (`apps/app/src/service-worker.ts`);
// the Mac's check is the shell's (`apps/app/src/mac-updates.ts`).
import type { FailureKind } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME } from './app-info';
import { localValue } from './local-value';
import { isRecord } from '@cinnabar/filter';
import { parsedJson } from './json';

/** What the new version asks of the person: a browser's reload, or the Mac app's download of a newer release. */
export type NewVersion = { kind: 'reload' } | { kind: 'download'; version: string };

/** `waiting`: the banner shows; `hidden`: × hid it until the app next launches. `next`: what it asks. */
export interface UpdateState {
  banner: 'waiting' | 'hidden';
  next: NewVersion;
}

export const UPDATE_READY = `A new version of ${APP_DISPLAY_NAME} is ready. Reload when it suits you; nothing you’ve saved is lost.`;

/** The banner's words for what the new version asks. */
export const updateText = (next: NewVersion): string =>
  next.kind === 'reload'
    ? UPDATE_READY
    : `${APP_DISPLAY_NAME} ${next.version} is out. Download it when it suits you; nothing you’ve saved is lost.`;

/** A version by semantic versioning's three numbers, nothing else (no `v`, no pre-release): `0.9.0`. */
const VERSION_FORM = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Whether `version` is a version: three numbers, none with a leading zero. */
export const isVersion = (version: string): boolean => VERSION_FORM.test(version);

/**
 * [UI-81] [AGENT-46] A release feed's text for `version`: the one form of the Mac's `latest.json` (ADR 219 amendment 2)
 * and the agent's feed (ADR 253 decision 4), written by the release scripts and read by `feedVersion`.
 */
export const feedText = (version: string): string => `${JSON.stringify({ version })}\n`;

/**
 * [AGENT-46] The version a feed's `text` names: a JSON object whose `version` is a version (three numbers); anything
 * else, null. Nothing else of the text is kept, so no other words of it can reach a client.
 */
export function feedVersion(text: string): string | null {
  const read = parsedJson(text)?.value;
  if (!isRecord(read)) return null;
  const { version } = read;
  return typeof version === 'string' && isVersion(version) ? version : null;
}

/**
 * Whether `latest`, as the release's address gave it, is a newer version than `mine`. Anything that isn't three
 * numbers is no newer version: a file that isn't one shows no banner.
 */
export function isNewerVersion(latest: string, mine: string): boolean {
  const a = VERSION_FORM.exec(latest.trim());
  const b = VERSION_FORM.exec(mine);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    const d = Number(a[i]) - Number(b[i]);
    if (d !== 0) return d > 0;
  }
  return false;
}

/**
 * [UI-81] ADR 254 decision 5: the Mac app's *Check for updates*, kept on this device only, on until turned off there; a
 * device's own, which a join carries.
 */
export const MAC_UPDATES = localValue<boolean>('macUpdates', 'device', (v) => (typeof v === 'boolean' ? v : undefined));

/** [UI-81] The switch as read: on unless turned off on this device. */
export const macUpdatesOn = (kept: boolean | undefined): boolean => kept ?? true;

/** [UI-81] [UI-113] ADR 243 decision 7: what the Mac's update check came to. */
export type UpdateOutcome =
  | { kind: 'newer'; version: string }
  | { kind: 'latest' }
  | { kind: 'unreadable' }
  | { kind: 'failed'; failure: FailureKind };

/** The update check's answer as an outcome: a version newer than `mine` (as parsed: three numbers), the latest, or not a version. */
export function updateOutcome(answer: string, mine: string): UpdateOutcome {
  const version = answer.trim();
  if (!isVersion(version)) return { kind: 'unreadable' };
  return isNewerVersion(version, mine) ? { kind: 'newer', version } : { kind: 'latest' };
}

/**
 * ADR 219 amendment 2, point 4: a page under one of the project's links (`project-links.json`: its website, its source) by
 * its path, the one way their addresses are made, a trailing slash on the link or none.
 */
export const linkPage = (link: string, path: `/${string}`): string => `${link.replace(/\/+$/, '')}${path}`;

/** The latest release's file on the website; the shell asks no other address (`latest_address_allowed` in its lib.rs). */
export const MAC_LATEST_PATH = '/mac/latest.json';

/** ADR 219 amendment 2, point 4: the address the Mac app asks for the latest release, on the project's website. */
export const macLatestAddress = (website: string): string => linkPage(website, MAC_LATEST_PATH);

/** …and the page *Download* opens: the Install page's steps for updating the Mac app, quitting it first among them. */
export const macDownloadPage = (website: string): string => linkPage(website, '/docs/install#updating-the-mac-app');
