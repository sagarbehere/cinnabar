// [AGENT-43] [SYNC-13] ADR 250 decision 20: the agent on Linux, run by systemd as its own system user. The program in
// /opt, root's and read-only to the service; the installation's folder in /var/lib, the agent's user's alone; the
// command a wrapper that runs every command as that user on that folder, and `uninstall` as root.
import { AGENT_COMMAND, AGENT_SYSTEM_USER, AGENT_VERSION, APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import { agentCommand } from '../command-text';
import { DOWNLOAD_LAYOUT } from './layout';
import type { InstallCommand, InstallStep, ServiceCommands } from './steps';

/** The service's user; the command, the service and its folders share its name. */
const USER = AGENT_SYSTEM_USER;

/** [AGENT-31] [AGENT-47] The systemd service's commands, as the person runs them. */
export const LINUX_SERVICE: ServiceCommands = {
  start: `sudo systemctl start ${USER}`,
  restart: `sudo systemctl restart ${USER}`,
  startsOnJoin: false,
};

/** Where an installation on Linux keeps each thing. */
export const LINUX_PATHS = {
  program: `/opt/${USER}`,
  folder: `/var/lib/${USER}`,
  unit: `/etc/systemd/system/${USER}.service`,
  command: `/usr/local/bin/${AGENT_COMMAND}`,
} as const;

const node = `${LINUX_PATHS.program}/${DOWNLOAD_LAYOUT.node}`;
const agent = `${LINUX_PATHS.program}/${DOWNLOAD_LAYOUT.agent}`;
const installer = `${LINUX_PATHS.program}/${DOWNLOAD_LAYOUT.installer}`;
const phrase = `${LINUX_PATHS.folder}/phrase`;
/** [AGENT-43] Left by `join` once it is done: the service starts only then. */
const joinedMarker = `${LINUX_PATHS.folder}/joined`;

/**
 * The systemd service: started only once a join has finished (the mark it leaves), restarted after a failure,
 * sandboxed to its own folder. Not `ProcSubset=pid`, which hides all of `/proc` but its processes: Node reads more of it
 * (`/proc/cpuinfo`, `/proc/meminfo`), not yet checked under it.
 */
export const systemdUnit =
  (): string => `# The ${APP_DISPLAY_NAME} agent ([AGENT-43]). Installed by its download's install.sh; removed by: sudo ${agentCommand`uninstall`}
[Unit]
Description=${APP_DISPLAY_NAME} agent (MCP for AI clients)
After=network-online.target
Wants=network-online.target
# Until the installation has joined an account (${agentCommand`join`}, which leaves this file when done), there is nothing to serve.
ConditionPathExists=${joinedMarker}
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
User=${USER}
Group=${USER}
ExecStart=${node} ${agent} serve --dir ${LINUX_PATHS.folder}
StateDirectory=${USER}
StateDirectoryMode=0700
WorkingDirectory=${LINUX_PATHS.folder}
Restart=on-failure
RestartSec=5
UMask=0077

# Sandbox: it may write only its folder; it reaches the relay over the network and its clients on 127.0.0.1.
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RemoveIPC=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged
# a ceiling against a runaway, about three times a large account's use: 366 MB served with 10,000 tasks, every view run
MemoryMax=1G
TasksMax=64
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
`;

/**
 * The command: every command run as the agent's user on the installation's folder (only that user can read it and
 * reach the service's socket), `uninstall` as root, and `connect` as the person who runs it, on no folder: it sets up
 * their own assistant, reaching the agent's half through this command again ([AGENT-47]). A folder of the person's own
 * isn't this installation's: refused.
 */
export const linuxWrapper = (): string => `#!/bin/sh
# The ${APP_DISPLAY_NAME} agent's command ([AGENT-43]), installed by its download's install.sh.
set -eu
NODE=${node}
case "\${1:-}" in
  uninstall)
    shift
    if [ "$(id -u)" = 0 ]; then exec "$NODE" ${installer} uninstall "$@"; fi
    exec sudo "$NODE" ${installer} uninstall "$@" ;;
  install)
    echo "${AGENT_COMMAND}: install or update from a download: sudo sh <its folder>/install.sh" >&2
    exit 2 ;;
  connect) exec "$NODE" ${agent} "$@" ;;
esac
# a file the agent's user writes is one the person's client can't read: the secret goes to standard output instead
out() { echo "${AGENT_COMMAND}: through this command, give --out - and put the secret in a file of your own: > <file>" >&2; exit 2; }
previous=
for arg in "$@"; do
  case "$arg" in
    --dir | --dir=*) echo "${AGENT_COMMAND}: this installation's folder is ${LINUX_PATHS.folder}" >&2; exit 2 ;;
    --out=*) [ "$arg" = --out=- ] || out ;;
  esac
  if [ "$previous" = --out ] && [ "$arg" != - ]; then out; fi
  previous=$arg
done
if [ "$previous" = --out ]; then out; fi
# the agent's user may not enter the folder this was run from
cd /
if [ "$(id -un)" = ${USER} ]; then exec "$NODE" ${agent} "$@" --dir ${LINUX_PATHS.folder}; fi
# root switches without sudo, which a system worked on as root may not have; runuser is in /sbin, which a plain su leaves
# off the PATH
if [ "$(id -u)" = 0 ]; then PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH exec runuser -u ${USER} -- "$NODE" ${agent} "$@" --dir ${LINUX_PATHS.folder}; fi
exec sudo -u ${USER} -- "$NODE" ${agent} "$@" --dir ${LINUX_PATHS.folder}
`;

/** What the Linux plans are decided from. */
export interface LinuxFacts {
  /** The unpacked download being installed (install only). */
  download: string;
  userExists: boolean;
  /** Whether the folder holds an account's phrase: a replica for `uninstall` to offer to forget. */
  phrase: boolean;
  /** Whether a join finished there (its mark): the service starts. */
  joined: boolean;
  /** Whether the service's unit is installed. */
  installed: boolean;
  /** Whether systemd runs this system (`/run/systemd/system`, its own test): the service needs it. */
  systemd: boolean;
}

/** [AGENT-43] Why this system can't take the plan, in words, before any step; null when it can. */
export function linuxRefusal(command: InstallCommand, f: LinuxFacts): string | null {
  if (command === 'install' && !f.systemd)
    return 'this system isn’t running systemd, which the agent’s service needs (in WSL, turn it on with [boot] systemd=true in /etc/wsl.conf, then restart WSL). Nothing was changed.';
  return null;
}

/** [AGENT-43] [AGENT-47] An install's last step for the person: their assistants connected (Claude Desktop is the Mac's). */
const CONNECT_NEXT = `connect your assistants (${agentCommand`connect claude-code`})`;

const systemctl = (...args: string[]): InstallStep => ({ kind: 'run', argv: ['systemctl', ...args] });

function installPlan(f: LinuxFacts): InstallStep[] {
  const fresh = `${LINUX_PATHS.program}.new`;
  const old = `${LINUX_PATHS.program}.old`;
  return [
    { kind: 'say', text: `Installing the ${APP_DISPLAY_NAME} agent ${AGENT_VERSION} as the service ${USER}.` },
    ...(f.userExists
      ? []
      : [
          {
            kind: 'run',
            argv: ['useradd', '--system', '--user-group', '--no-create-home', '--home-dir', LINUX_PATHS.folder].concat([
              '--shell',
              '/usr/sbin/nologin',
              USER,
            ]),
          } as const,
        ]),
    { kind: 'folder', path: LINUX_PATHS.folder, mode: 0o700, owner: USER },
    // the new copy whole before the old one moves aside, and the old one removed only once the new one is in
    { kind: 'remove', path: fresh },
    { kind: 'remove', path: old },
    { kind: 'folder', path: fresh, mode: 0o755 },
    ...DOWNLOAD_LAYOUT.program.map((part): InstallStep => ({
      kind: 'copy',
      from: `${f.download}/${part}`,
      to: `${fresh}/${part}`,
    })),
    // a download unpacked under a strict umask (077) would leave the program unreadable to the service's user
    { kind: 'run', argv: ['chmod', '-R', 'a+rX,go-w', fresh] },
    // [AGENT-43] ADR 256: an update stops the old service before its program is replaced, so no command of the new
    // version runs beside it (their locks are different files); a first install has no unit to stop
    {
      kind: 'ifMissing',
      path: LINUX_PATHS.unit,
      then: [],
      otherwise: [systemctl('stop', `${USER}.service`)],
    },
    // an install that ended between its two moves left no program: then there is nothing to move aside
    {
      kind: 'ifMissing',
      path: LINUX_PATHS.program,
      then: [],
      otherwise: [{ kind: 'move', from: LINUX_PATHS.program, to: old }],
    },
    { kind: 'move', from: fresh, to: LINUX_PATHS.program },
    { kind: 'remove', path: old },
    { kind: 'write', path: LINUX_PATHS.unit, text: systemdUnit(), mode: 0o644 },
    { kind: 'write', path: LINUX_PATHS.command, text: linuxWrapper(), mode: 0o755 },
    systemctl('daemon-reload'),
    systemctl('enable', `${USER}.service`),
    systemctl('restart', `${USER}.service`), // until a join has finished, its condition keeps it stopped
    // [AGENT-43] what comes next, in order: the service starts only once joined, and the assistants work once it runs
    {
      kind: 'say',
      text: f.joined
        ? `Installed and started. ${agentCommand`status`} says how it is. Next: ${CONNECT_NEXT}.`
        : f.phrase
          ? `Installed. A join didn't finish here. Next: join again with the same phrase (${agentCommand`join`}), then ${LINUX_SERVICE.start}, then ${CONNECT_NEXT}.`
          : `Installed. Next: join your account (${agentCommand`join`}), then ${LINUX_SERVICE.start}, then ${CONNECT_NEXT}.`,
    },
  ];
}

function uninstallPlan(f: LinuxFacts): InstallStep[] {
  const removed: InstallStep[] = [
    { kind: 'remove', path: LINUX_PATHS.unit },
    systemctl('daemon-reload'),
    { kind: 'remove', path: LINUX_PATHS.command },
    { kind: 'remove', path: LINUX_PATHS.program },
    { kind: 'remove', path: LINUX_PATHS.folder },
    ...(f.userExists ? [{ kind: 'run', argv: ['userdel', USER] } as const] : []),
    { kind: 'say', text: `Removed the ${APP_DISPLAY_NAME} agent, its folder and its user.` },
  ];
  // not forgotten: the program and the command stay, so the replica can still be forgotten and this run again
  const kept: InstallStep[] = [
    {
      kind: 'say',
      text: `The service is stopped and disabled. Its replica stays in ${LINUX_PATHS.folder}, so the program stays too: forget it with ${agentCommand`forget`}, then sudo ${agentCommand`uninstall`}.`,
    },
  ];
  return [
    ...(f.installed ? [systemctl('disable', '--now', `${USER}.service`)] : []),
    // forget asks the person, as the agent's user: root is refused by the folder's owner check
    ...(f.phrase
      ? [
          {
            kind: 'run',
            argv: ['runuser', '-u', USER, '--', node, agent, 'forget', '--dir', LINUX_PATHS.folder],
          } as const,
        ]
      : []),
    { kind: 'ifMissing', path: phrase, then: removed, otherwise: kept },
  ];
}

/** [AGENT-43] What `install` or `uninstall` does on Linux, from the machine's facts. */
export const linuxPlan = (command: InstallCommand, facts: LinuxFacts): InstallStep[] =>
  command === 'install' ? installPlan(facts) : uninstallPlan(facts);
