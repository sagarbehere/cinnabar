// [UI-111] ADR 211: a native app's web-view storage cleared, told apart from a reinstall by the shell's own mark, a file
// outside that storage. The mark's text, read and written only here, and what the start-up screen says.
import { isRecord } from '@cinnabar/filter';
import { parsedJson } from './json';
import { relayProblem } from './relay';
import type { NativeOs } from './native-os';

/** What the shell's mark holds: this account's relay, or none (this device doesn't sync it). */
export interface ShellMark {
  relay: string | null;
}

/** The mark's text, as the shell keeps it. */
export const shellMarkText = (relay: string | null): string => JSON.stringify({ relay });

/** The mark's text as read: one that isn't a mark, or names no relay, holds none (lesson 6), so the screen never offers a relay it can't use. */
export function readShellMark(text: string): ShellMark {
  const parsed = parsedJson(text)?.value;
  const relay = isRecord(parsed) ? parsed.relay : undefined;
  return { relay: typeof relay === 'string' && relayProblem(relay) === null ? relay : null };
}

/**
 * [UI-111] The screen's words (D170), by the OS the app runs on and the relay the mark holds. *Open my account again*
 * shows only beside a relay to sync it back from: the choice that opens it takes the relay, so none can't offer it.
 */
export function clearedStorageText(os: NativeOs, mark: ShellMark): string {
  const cleared = `This device’s data was cleared, by ${os} or by you.`;
  return mark.relay === null
    ? `${cleared} This device wasn’t syncing, so its tasks can’t come back.`
    : `${cleared} Your account is still on the relay and your other devices.`;
}
