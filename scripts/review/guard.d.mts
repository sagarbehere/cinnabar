/** Why a shell command is refused under ADR 046, or null when it may run. */
export function refusal(command: string): string | null;
/** Why an edit to this file is refused under ADR 046, or null. */
export function fileRefusal(path: string | undefined): string | null;
