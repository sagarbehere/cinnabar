// This device's label ([DATA-09], ADR 091): chosen on each device and kept only there, in its LocalState
// ([DATA-13]); it signs the writes made from then on and is never an identity (docs/architecture.md §4 rule 5).
import { foldCase } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { AGENT_DEVICE, REPAIR_DEVICE } from './app-info';
import { CoreError, type CoreContext } from './context';
import { localValue, readLocal, writeLocal } from './local-value';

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

/** Which keys a platform shows and takes ([CMD-07]): Apple's (`⌘`), or the rest's (`Ctrl`). */
export type KeyPlatform = 'mac' | 'other';

/** [UI-40] [CMD-07] An iPhone or an iPad, from the one reading of the platform (`platformName`), in any browser. */
export const isIos = (name: PlatformName): boolean => name === 'iPhone' || name === 'iPad';

/**
 * [UI-40] ADR 168 (R-214): whether the browser is Safari itself on an iPhone or iPad, from the one reading of the platform
 * (`platformName`) and the user agent's app name: Chrome's, Firefox's and Edge's apps on iOS use WebKit too, and say so.
 */
export const isIosSafari = (name: PlatformName, userAgent: string): boolean =>
  isIos(name) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);

/** [CMD-07] (R-138) The key platform of a device, from the one reading of the browser (`platformName`): an iPhone's and an iPad's are Apple's. */
export const keyPlatform = (name: PlatformName): KeyPlatform => (name === 'Mac' || isIos(name) ? 'mac' : 'other');

/** Why a label can't be this device's name, or null: trimmed, 1–40 characters, not reserved in any case ([DATA-09]). */
export function labelProblem(label: string): string | null {
  const name = label.trim();
  if (name === '') return 'This device needs a name.';
  if ([...name].length > MAX_LABEL) return `A device’s name has at most ${MAX_LABEL} characters.`;
  if (RESERVED.includes(foldCase(name))) return `“${name}” is kept for the app’s own changes.`;
  return null;
}

/** [DATA-09] The label as kept, a device's own (a join carries it, ADR 140): one this version refuses, a reserved one an older version kept among them, reads as none (lesson 6). */
export const DEVICE_LABEL = localValue<string>('device_label', 'device', (v) =>
  typeof v === 'string' && labelProblem(v) === null ? v.trim() : undefined,
);

/** The label this device signs with: the one it was given, else the platform's name. Writes nothing. */
export async function deviceLabel(local: Pick<LocalState, 'get'>, platform: PlatformName): Promise<string> {
  return (await readLocal(local, DEVICE_LABEL)) ?? platform;
}

/**
 * [CMD-48] ADR 167: the name this device keeps, as another window (or this one) kept it, followed: it signs the writes
 * made from now on. Returns it, or undefined when none is kept (the start's label stays). Writes nothing.
 */
export async function followDeviceLabel(local: Pick<LocalState, 'get'>, ctx: CoreContext): Promise<string | undefined> {
  const label = await readLocal(local, DEVICE_LABEL);
  if (label !== undefined) ctx.device = label;
  return label;
}

/** [CMD-48] Names this device: kept on it, and signing the writes made from now on. Returns the name kept. */
export async function renameDevice(
  local: Pick<LocalState, 'set' | 'oneAtATime'>,
  ctx: CoreContext,
  label: string,
): Promise<string> {
  const problem = labelProblem(label);
  if (problem) throw new CoreError(problem);
  const name = label.trim();
  await writeLocal(local, DEVICE_LABEL, name);
  ctx.device = name;
  return name;
}
