/** Why a shell command is refused under ADR 046, or null when it may run; `cwd` is where the shell starts (this repository when unknown). */
export function refusal(command: string, cwd?: string): string | null;
/** ADR 114: whether a shell command starts npx, tsc, vitest or playwright directly. */
export function startsTestTool(command: string): boolean;
/** ADR 114: why a command is refused while `run` (the full run holding the lock, or null) goes. */
export function fullRunRefusal(command: string, run: { commit: string; startedAt: string } | null): string | null;
/** Why an edit to this file is refused under ADR 046, or null. */
export function fileRefusal(path: string | undefined): string | null;
/** ADR 118: why a `grep -E`, `egrep` or `git grep -E` with `\b` in its pattern is refused, or null. */
export function searchRefusal(command: string): string | null;
