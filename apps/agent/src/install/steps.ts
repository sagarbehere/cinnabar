// [AGENT-43] ADR 250 decision 20: an install, update or removal as a list of steps, decided from the machine's facts
// without touching it (`linux.ts`, `macos.ts`) and then done by `apply.ts`, or listed by `--dry-run` (`stepText`).

/** One thing an install does. Paths are absolute; a user is a name. */
export type InstallStep =
  | { kind: 'say'; text: string }
  | { kind: 'run'; argv: readonly string[] }
  /**
   * A folder made if missing, then given its mode (and owner, when one is named); with `keepMode`, a folder of the
   * person's own that exists already (`~/.local/bin`) keeps the mode they gave it.
   */
  | { kind: 'folder'; path: string; mode: number; owner?: string; keepMode?: boolean }
  /** A copy of a folder's whole tree, which must not exist yet. */
  | { kind: 'copy'; from: string; to: string }
  | { kind: 'move'; from: string; to: string }
  /** The command run every half second until it fails, for at most `seconds`, then a failure: waiting for a process to end. */
  | { kind: 'waitUntilFails'; argv: readonly string[]; seconds: number }
  /** Removed with everything in it; nothing there is no failure. */
  | { kind: 'remove'; path: string }
  /** A symbolic link at `path` to `to`, replacing what was there. */
  | { kind: 'link'; path: string; to: string }
  /** A file written whole with its mode, replacing what was there. */
  | { kind: 'write'; path: string; text: string; mode: number }
  /**
   * [AGENT-47] A failure unless the file holds `text` exactly (null: there is no file): one another program changed since
   * it was read (`as: 'read'`), or a write that wasn't kept (`as: 'written'`).
   */
  | { kind: 'expect'; path: string; text: string | null; as: 'read' | 'written' }
  /** Steps done only if `path` doesn't exist when this step is reached (a `forget` before it may have removed it). */
  | { kind: 'ifMissing'; path: string; then: readonly InstallStep[]; otherwise: readonly InstallStep[] };

/**
 * [AGENT-31] [AGENT-47] How the person starts and restarts the installed service, as each system's install module words
 * it; `startsOnJoin`: the service starts by itself once a join has finished (launchd's), so a join needs no start.
 */
export interface ServiceCommands {
  start: string;
  restart: string;
  startsOnJoin: boolean;
}

/** What `install.mjs` was asked. */
export type InstallCommand = 'install' | 'uninstall';

/** A word as a POSIX shell reads it back unchanged: as it is when plain, else in single quotes. */
export const shellWord = (s: string): string => (/^[\w./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** A command as the person can copy and run it: each word as `shellWord` writes it (a path with a space stays one word). */
export const commandLine = (argv: readonly string[]): string => argv.map(shellWord).join(' ');

/** What `--dry-run` says before its steps: nothing was done. */
const DRY_RUN_HEADING = 'It would do this, and has done nothing:';

/** [AGENT-43] [AGENT-47] `--dry-run`'s listing: its heading, then each step (`before` first, already in words), indented. */
export const planLines = (steps: readonly InstallStep[], before: readonly string[] = []): string[] => [
  DRY_RUN_HEADING,
  ...before.map((line) => `  ${line}`),
  ...steps.map((s) => stepText(s, '  ')),
];

const octal = (mode: number) => mode.toString(8).padStart(4, '0');

/** A step as `--dry-run` lists it, one line or more. */
export function stepText(step: InstallStep, indent = ''): string {
  switch (step.kind) {
    case 'say':
      return `${indent}say: ${step.text}`;
    case 'run':
      return `${indent}run: ${commandLine(step.argv)}`;
    case 'waitUntilFails':
      return `${indent}wait, at most ${step.seconds} s, until this fails: ${commandLine(step.argv)}`;
    case 'folder':
      return `${indent}folder: ${step.path} (${octal(step.mode)}${step.owner ? `, ${step.owner}'s` : ''})`;
    case 'copy':
      return `${indent}copy: ${step.from} → ${step.to}`;
    case 'move':
      return `${indent}move: ${step.from} → ${step.to}`;
    case 'remove':
      return `${indent}remove: ${step.path}`;
    case 'write':
      return `${indent}write: ${step.path} (${octal(step.mode)})`;
    case 'link':
      return `${indent}link: ${step.path} → ${step.to}`;
    case 'expect':
      return `${indent}check: ${step.path} is as ${step.as}`;
    case 'ifMissing':
      return [
        `${indent}if ${step.path} is gone:`,
        ...step.then.map((s) => stepText(s, `${indent}  `)),
        ...(step.otherwise.length ? [`${indent}else:`, ...step.otherwise.map((s) => stepText(s, `${indent}  `))] : []),
      ].join('\n');
  }
}

/** [AGENT-43] The installer's commands and its one flag, as it reads them (and its README names them). */
export const INSTALL_COMMANDS: readonly InstallCommand[] = ['install', 'uninstall'];
export const DRY_RUN_FLAG = '--dry-run';

/** [AGENT-43] `install.mjs`'s arguments: the command (`install` unless given) and `--dry-run`; or why they can't be read. */
export function installArgs(
  argv: readonly string[],
): { command: InstallCommand; dryRun: boolean } | { problem: string } {
  const [first, ...rest] = argv[0] === undefined || argv[0].startsWith('--') ? ['install', ...argv] : argv;
  const command = INSTALL_COMMANDS.find((c) => c === first);
  if (!command) return { problem: `There’s no command “${first}”: ${INSTALL_COMMANDS.join(' or ')}.` };
  const unknown = rest.filter((a) => a !== DRY_RUN_FLAG);
  if (unknown.length) return { problem: `${command} takes only ${DRY_RUN_FLAG}, not ${unknown.join(' ')}.` };
  return { command, dryRun: rest.includes(DRY_RUN_FLAG) };
}
