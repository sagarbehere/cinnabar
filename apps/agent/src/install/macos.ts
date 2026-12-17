// [AGENT-43] [SYNC-13] ADR 250 decision 20: the agent on the Mac, run by launchd as the person's own agent (no sudo).
// The program inside the installation's folder (`program/`, which `forget` leaves, removing only what it names), the
// launchd agent kept alive while the installation has joined, its output under ~/Library/Logs, and the command a
// launcher linked from ~/.local/bin. launchd starts the service from the program's app, registered with Launch
// Services, so that macOS's notice and Login Items name it after the app, not after Node (ADR 259).
import {
  AGENT_BUNDLE_ID,
  AGENT_COMMAND,
  AGENT_DISPLAY_NAME,
  AGENT_VERSION,
  APP_DISPLAY_NAME,
} from '@cinnabar/core/app-info';
import { join } from 'node:path';
import { agentFolder } from '../folder';
import { agentCommand } from '../command-text';
import { DOWNLOAD_LAYOUT } from './layout';
import { shellWord, type InstallCommand, type InstallStep, type ServiceCommands } from './steps';

/** The command's name, as the person types it. */
const COMMAND = AGENT_COMMAND;

/** Where an installation on the Mac keeps each thing, for the person whose home is `home`. */
export function macPaths(home: string) {
  const folder = agentFolder(undefined, { platform: 'darwin', home, env: {} });
  const program = join(folder, 'program');
  const label = AGENT_BUNDLE_ID;
  return {
    folder,
    program,
    phrase: join(folder, 'phrase'),
    /** [AGENT-43] Left by `join` once it is done: what keeps the service alive. */
    joined: join(folder, 'joined'),
    node: join(program, DOWNLOAD_LAYOUT.node),
    agent: join(program, DOWNLOAD_LAYOUT.agent),
    /** [AGENT-43] The app launchd starts the service from, and its launcher (ADR 259). */
    serviceApp: join(program, DOWNLOAD_LAYOUT.serviceApp),
    service: join(program, DOWNLOAD_LAYOUT.serviceLauncher),
    launcher: join(program, 'bin', COMMAND),
    command: join(home, '.local', 'bin', COMMAND),
    label,
    plist: join(home, 'Library', 'LaunchAgents', `${label}.plist`),
    logs: join(home, 'Library', 'Logs', AGENT_DISPLAY_NAME),
  };
}

/** [AGENT-31] [AGENT-47] The launchd agent's commands for the person whose `uid` and `home` it runs as; it starts by itself once joined. */
export const macService = (uid: number, home: string): ServiceCommands => {
  const target = `gui/${uid}/${macPaths(home).label}`;
  return { start: `launchctl kickstart ${target}`, restart: `launchctl kickstart -k ${target}`, startsOnJoin: true };
};

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The launchd agent: `serve` on the default folder, kept alive while the installation has joined (the file `join`
 * leaves once done), so it starts when a join ends and is not started again after `forget`; restarted 10 s after it ends.
 * It starts the app's launcher, which runs the program's Node on the agent at once, and names the app as its own, so
 * Login Items shows the app's name (ADR 259).
 */
export function launchdPlist(home: string): string {
  const p = macPaths(home);
  const string = (s: string) => `<string>${xml(s)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- The ${xml(APP_DISPLAY_NAME)} agent ([AGENT-43]). Installed by its download's install.sh; removed by: ${agentCommand`uninstall`} -->
<plist version="1.0">
<dict>
  <key>Label</key>
  ${string(p.label)}
  <key>ProgramArguments</key>
  <array>
    ${string(p.service)}
    ${string('serve')}
    ${string('--dir')}
    ${string(p.folder)}
  </array>
  <key>AssociatedBundleIdentifiers</key>
  <array>
    ${string(AGENT_BUNDLE_ID)}
  </array>
  <key>KeepAlive</key>
  <dict>
    <key>PathState</key>
    <dict>
      <key>${xml(p.joined)}</key>
      <true/>
    </dict>
  </dict>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  ${string(join(p.logs, 'service.log'))}
  <key>StandardErrorPath</key>
  ${string(join(p.logs, 'service.log'))}
</dict>
</plist>
`;
}

/**
 * The command: the installed Node on the installed agent, wherever it is linked from, on the folder the service
 * serves (a folder of one's own, by `--dir` or the variable, would be one no service starts on: refused).
 */
export function macLauncher(home: string): string {
  const p = macPaths(home);
  const quoted = shellWord;
  return `#!/bin/sh
# The ${APP_DISPLAY_NAME} agent's command ([AGENT-43]), installed by its download's install.sh.
unset CINNABAR_AGENT_DIR
case "\${1:-}" in
  uninstall) exec ${quoted(p.node)} ${quoted(join(p.program, DOWNLOAD_LAYOUT.installer))} "$@" ;;
  install) echo "${COMMAND}: install or update from a download: sh <its folder>/install.sh" >&2; exit 2 ;;
esac
for arg in "$@"; do
  case "$arg" in
    --dir | --dir=*) echo "${COMMAND}: this installation's folder is ${p.folder}" >&2; exit 2 ;;
  esac
done
exec ${quoted(p.node)} ${quoted(p.agent)} "$@" --dir ${quoted(p.folder)}
`;
}

/** [AGENT-43] [AGENT-47] An install's last step for the person: their assistants connected. */
const CONNECT_NEXT = `connect your assistants (${agentCommand`connect claude-code`}, or claude-desktop)`;

/** Launch Services' own tool: `-f` registers an app, so macOS knows its name; `-u` forgets it. */
export const LSREGISTER =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** How long an update or uninstall waits for the service's process to end once launchd unloads it. */
const STOP_WAIT_S = 30;

/**
 * [AGENT-43] The service unloaded, and its process ended: `launchctl bootout` returns before the process has (it closes
 * its replica first), and while it runs it holds the lock `forget` and a new service need. launchd lists the agent until
 * then.
 */
const stopSteps = (f: MacFacts, label: string): InstallStep[] =>
  f.loaded
    ? [
        { kind: 'run', argv: ['launchctl', 'bootout', `gui/${f.uid}/${label}`] },
        { kind: 'waitUntilFails', argv: ['launchctl', 'print', `gui/${f.uid}/${label}`], seconds: STOP_WAIT_S },
      ]
    : [];

/** What the Mac plans are decided from. */
export interface MacFacts {
  /** The unpacked download being installed (install only). */
  download: string;
  home: string;
  uid: number;
  /** Whether the folder holds an account's phrase: a replica for `uninstall` to offer to forget. */
  phrase: boolean;
  /** Whether a join finished there (its mark): the service starts. */
  joined: boolean;
  /** Whether launchd has the agent loaded now. */
  loaded: boolean;
  /** The person's `PATH` when they ran install.sh, to say whether the command will be found. */
  path: string;
}

function installPlan(f: MacFacts): InstallStep[] {
  const p = macPaths(f.home);
  const fresh = `${p.program}.new`;
  const old = `${p.program}.old`;
  const onPath = f.path.split(':').includes(join(f.home, '.local', 'bin'));
  return [
    {
      kind: 'say',
      text: `Installing the ${APP_DISPLAY_NAME} agent ${AGENT_VERSION} as your launchd agent ${p.label}.`,
    },
    ...stopSteps(f, p.label),
    { kind: 'folder', path: p.folder, mode: 0o700 },
    { kind: 'folder', path: p.logs, mode: 0o700 },
    { kind: 'remove', path: fresh },
    { kind: 'remove', path: old },
    { kind: 'folder', path: fresh, mode: 0o755 },
    ...DOWNLOAD_LAYOUT.macProgram.map((part): InstallStep => ({
      kind: 'copy',
      from: join(f.download, part),
      to: join(fresh, part),
    })),
    { kind: 'folder', path: join(fresh, 'bin'), mode: 0o755 },
    { kind: 'write', path: join(fresh, 'bin', COMMAND), text: macLauncher(f.home), mode: 0o755 },
    { kind: 'ifMissing', path: p.program, then: [], otherwise: [{ kind: 'move', from: p.program, to: old }] },
    { kind: 'move', from: fresh, to: p.program },
    { kind: 'remove', path: old },
    // [AGENT-43] the app known to Launch Services before launchd starts it: unknown, macOS names its signer instead
    { kind: 'run', argv: [LSREGISTER, '-f', p.serviceApp] },
    { kind: 'folder', path: join(f.home, '.local', 'bin'), mode: 0o755, keepMode: true },
    { kind: 'link', path: p.command, to: p.launcher },
    { kind: 'folder', path: join(f.home, 'Library', 'LaunchAgents'), mode: 0o755, keepMode: true },
    { kind: 'write', path: p.plist, text: launchdPlist(f.home), mode: 0o644 },
    { kind: 'run', argv: ['launchctl', 'bootstrap', `gui/${f.uid}`, p.plist] },
    // [AGENT-43] what comes next, in order; the assistants connected by `connect` ([AGENT-47]), each client alike
    {
      kind: 'say',
      text: f.joined
        ? `Installed and started. ${agentCommand`status`} says how it is. Next: ${CONNECT_NEXT}.`
        : f.phrase
          ? `Installed. A join didn't finish here. Next: join again with the same phrase (${agentCommand`join`}), then ${CONNECT_NEXT}.`
          : `Installed. Next: join your account (${agentCommand`join`}), then ${CONNECT_NEXT}.`,
    },
    ...(onPath
      ? []
      : [
          {
            kind: 'say',
            text: `${join(f.home, '.local', 'bin')} isn't on your PATH: add it (echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zprofile), or run ${p.command}.`,
          } as const,
        ]),
  ];
}

function uninstallPlan(f: MacFacts): InstallStep[] {
  const p = macPaths(f.home);
  const removed: InstallStep[] = [
    { kind: 'remove', path: p.plist },
    // [AGENT-43] Launch Services forgets the app before it goes; an install stopped before the program has none.
    // `-u` fails on an app Launch Services doesn't know (an install stopped before registering it, a rebuilt database,
    // a home moved to another Mac), which would leave uninstall stuck there: registered first, it always succeeds.
    {
      kind: 'ifMissing',
      path: p.serviceApp,
      then: [],
      otherwise: [
        { kind: 'run', argv: [LSREGISTER, '-f', p.serviceApp] },
        { kind: 'run', argv: [LSREGISTER, '-u', p.serviceApp] },
      ],
    },
    { kind: 'remove', path: p.command },
    { kind: 'remove', path: p.logs },
    { kind: 'remove', path: p.folder },
    { kind: 'say', text: `Removed the ${APP_DISPLAY_NAME} agent and its folder.` },
  ];
  const kept: InstallStep[] = [
    {
      kind: 'say',
      text: `The service is stopped. Its replica stays in ${p.folder}, so the program stays too: forget it with ${agentCommand`forget`}, then ${agentCommand`uninstall`}.`,
    },
  ];
  return [
    ...stopSteps(f, p.label),
    // a plist left loaded would start the service again while the join's mark is there; once unloaded, forget may run
    { kind: 'remove', path: p.plist },
    // forget asks when there's an account to lose; an installation that never joined holds only its settings and its
    // tokens' Keychain items, forgotten without asking ([AGENT-43]), when an install got as far as the program
    ...(f.phrase
      ? [{ kind: 'run', argv: [p.node, p.agent, 'forget', '--dir', p.folder] } as const]
      : [
          {
            kind: 'ifMissing',
            path: p.agent,
            then: [],
            otherwise: [{ kind: 'run', argv: [p.node, p.agent, 'forget', '--yes', '--dir', p.folder] }],
          } as const,
        ]),
    { kind: 'ifMissing', path: p.phrase, then: removed, otherwise: kept },
  ];
}

/** [AGENT-43] What `install` or `uninstall` does on the Mac, from the machine's facts. */
export const macPlan = (command: InstallCommand, facts: MacFacts): InstallStep[] =>
  command === 'install' ? installPlan(facts) : uninstallPlan(facts);
