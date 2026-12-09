// This device's label ([DATA-09], ADR 091): chosen on each device and kept only there, in its LocalState
// ([DATA-13]); it signs the writes made from then on and is never an identity (docs/architecture.md §4 rule 5).
import { foldCase } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { AGENT_LABEL_PREFIX, REPAIR_DEVICE } from './app-info';
import { CoreError, type CoreContext } from './context';
import { localValue, readLocal, writeLocal } from './local-value';
import { oneLineName } from './one-line';

const MAX_LABEL = 40;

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

/**
 * Why a label can't be this device's name, or null: trimmed, 1–40 characters, not the repairs' label and not starting
 * with an agent's prefix, in any case ([DATA-09]).
 */
export function labelProblem(label: string): string | null {
  const name = oneLineName(label); // [DATA-68]
  if (name === '') return 'This device needs a name.';
  if ([...name].length > MAX_LABEL) return `A device’s name has at most ${MAX_LABEL} characters.`;
  const folded = foldCase(name);
  if (folded === REPAIR_DEVICE) return `“${name}” is kept for the app’s own changes.`;
  if (folded.startsWith(AGENT_LABEL_PREFIX))
    return `Names starting with “${AGENT_LABEL_PREFIX}” are kept for AI agents.`;
  return null;
}

/**
 * [AGENT-31] Why `name` can't be a new agent token's name, or null: a name a device could have (`labelProblem`: it signs as
 * `agent:<name>`, so it doesn't start with that itself), unique among the installation's live tokens (`taken`) after
 * trimming and ignoring case, so two tokens never sign alike.
 */
export function agentNameProblem(name: string, taken: readonly string[]): string | null {
  const problem = labelProblem(name);
  if (problem) return problem;
  return taken.some((t) => agentNameKey(t) === agentNameKey(name))
    ? `A token is already called “${oneLineName(name)}”.`
    : null;
}

/** [AGENT-31] A token's name as names are compared: trimmed, case ignored. */
export const agentNameKey = (name: string): string => foldCase(oneLineName(name));

/** [AGENT-06] ADR 250 decision 1: the label an agent signs with, `agent:<its token's name>`; the one maker of one. */
export const agentLabel = (name: string): string => `${AGENT_LABEL_PREFIX}${name}`;

/**
 * [AGENT-06] [UI-05] The name in an agent's label (`agentLabel`'s, its exact prefix), trimmed; null for a device's. A row a
 * person's device signed `agent:…` before the prefix was kept for agents (0.10.1 and earlier) reads as an agent's: a
 * synced `updated_by` is only shown, as text (lesson 6).
 */
export function agentName(label: string): string | null {
  return label.startsWith(AGENT_LABEL_PREFIX) ? oneLineName(label.slice(AGENT_LABEL_PREFIX.length)) : null;
}

/** [DATA-09] The label as kept, a device's own (a join carries it, ADR 140): one this version refuses, a reserved one an older version kept among them, reads as none (lesson 6). */
export const DEVICE_LABEL = localValue<string>('device_label', 'device', (v) =>
  typeof v === 'string' && labelProblem(v) === null ? oneLineName(v) : undefined,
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
  const name = oneLineName(label); // [DATA-68]
  await writeLocal(local, DEVICE_LABEL, name);
  ctx.device = name;
  return name;
}
