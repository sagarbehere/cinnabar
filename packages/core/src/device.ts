// This device's label ([DATA-09], ADR 091): chosen on each device and kept only there, in its LocalState
// ([DATA-13]); it signs the writes made from then on and is never an identity (docs/architecture.md §4 rule 5).
import type { LocalState } from '@cinnabar/storage/adapter';
import { AGENT_DEVICE, REPAIR_DEVICE } from './app-info';
import { THEME_KEY } from './commands/theme';
import { CoreError, type CoreContext } from './context';

/** The LocalState key the label is kept under. */
const LABEL_KEY = 'device_label';

/**
 * [UI-23] The local state that is this device's rather than its account's ([DATA-13]): its name and its theme, which
 * joining another account carries into it (ADR 140). The relay is set there apart (`setRelay`); the rest (what is
 * collapsed, the last view) belongs to the account.
 */
export const DEVICE_STATE_KEYS = [LABEL_KEY, THEME_KEY] as const;
const MAX_LABEL = 40;
/** Labels no device may take: the agent's and the repairs' ([DATA-09]). */
const RESERVED = [AGENT_DEVICE, REPAIR_DEVICE];

/** What a device is called until it is named: the platform's name, from what the browser says about itself. */
export type PlatformName = 'Mac' | 'iPhone' | 'iPad' | 'Windows' | 'Android' | 'Linux' | 'Browser';

/**
 * The platform's name from the browser's user agent. An iPad asks for the desktop site, so its user agent
 * says Macintosh; it is told apart by its touch screen (`maxTouchPoints`, which a Mac reports as 0).
 * Android says Linux too, so it is told apart first (ADR 095).
 */
export function platformName(userAgent: string, maxTouchPoints: number): PlatformName {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'Mac';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Linux|X11/.test(userAgent)) return 'Linux';
  return 'Browser';
}

/** Why a label can't be this device's name, or null: trimmed, 1–40 characters, not reserved in any case ([DATA-09]). */
export function labelProblem(label: string): string | null {
  const name = label.trim();
  if (name === '') return 'This device needs a name.';
  if ([...name].length > MAX_LABEL) return `A device’s name has at most ${MAX_LABEL} characters.`;
  if (RESERVED.includes(name.toLowerCase())) return `“${name}” is kept for the app’s own changes.`;
  return null;
}

/** The label this device signs with: the one it was given, else the platform's name. Writes nothing. */
export async function deviceLabel(local: Pick<LocalState, 'get'>, platform: PlatformName): Promise<string> {
  return (await local.get<string>(LABEL_KEY)) ?? platform;
}

/** [CMD-48] Names this device: kept on it, and signing the writes made from now on. Returns the name kept. */
export async function renameDevice(local: Pick<LocalState, 'set'>, ctx: CoreContext, label: string): Promise<string> {
  const problem = labelProblem(label);
  if (problem) throw new CoreError(problem);
  const name = label.trim();
  await local.set(LABEL_KEY, name);
  ctx.device = name;
  return name;
}
