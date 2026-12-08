// [AGENT-43] [SYNC-13] ADR 250 decision 20: the agent on Linux, run by systemd as its own system user. The program in
// /opt, root's and read-only to the service; the installation's folder in /var/lib, the agent's user's alone; the
// command a wrapper that runs every command as that user on that folder, and `uninstall` as root.
import { AGENT_SYSTEM_USER, APP_DISPLAY_NAME, APP_VERSION } from '@cinnabar/core/app-info';
import type { InstallCommand, InstallStep } from './steps';

/** The service's user; the command, the service and its folders share its name. */
const USER = AGENT_SYSTEM_USER;

/** Where an installation on Linux keeps each thing. */
export const LINUX_PATHS = {
  program: `/opt/${USER}`,
  folder: `/var/lib/${USER}`,
  unit: `/etc/systemd/system/${USER}.service`,
  command: `/usr/local/bin/${USER}`,
} as const;

/** The parts of a download the install copies, beside each other as they are in the download. */
const PROGRAM_PARTS = ['node', 'app', 'native'] as const;

const node = `${LINUX_PATHS.program}/node/bin/node`;
const agent = `${LINUX_PATHS.program}/app/cinnabar-agent.mjs`;
const installer = `${LINUX_PATHS.program}/app/install.mjs`;
const phrase = `${LINUX_PATHS.folder}/phrase`;

/**
 * The systemd service: started only once the installation has joined (its phrase there), restarted after a failure,
 * sandboxed to its own folder. Not `ProcSubset=pid`, which hides `/proc/stat`: the lock reads a process's start with
 * `ps`, which needs it.
 */
export const systemdUnit =
  (): string => `# The ${APP_DISPLAY_NAME} agent ([AGENT-43]). Installed by its download's install.sh; removed by: sudo ${USER} uninstall
[Unit]
Description=${APP_DISPLAY_NAME} agent (MCP for AI clients)
After=network-online.target
Wants=network-online.target
# Until the installation has joined an account (${USER} join), there is nothing to serve.
ConditionPathExists=${phrase}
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
MemoryMax=1G
TasksMax=64
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
`;

/**
 * The command: every command run as the agent's user on the installation's folder (only that user can read it and
 * reach the service's socket), `uninstall` as root. A folder of the person's own isn't this installation's: refused.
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
    echo "${USER}: install or update from a download: sudo sh <its folder>/install.sh" >&2
    exit 2 ;;
esac
for arg in "$@"; do
  case "$arg" in
    --dir | --dir=*) echo "${USER}: this installation's folder is ${LINUX_PATHS.folder}" >&2; exit 2 ;;
  esac
done
# the agent's user may not enter the folder this was run from
cd /
if [ "$(id -un)" = ${USER} ]; then exec "$NODE" ${agent} "$@" --dir ${LINUX_PATHS.folder}; fi
exec sudo -u ${USER} -- "$NODE" ${agent} "$@" --dir ${LINUX_PATHS.folder}
`;

/** What the Linux plans are decided from. */
export interface LinuxFacts {
  /** The unpacked download being installed (install only). */
  download: string;
  userExists: boolean;
  /** Whether the installation has joined an account (its phrase is in the folder). */
  joined: boolean;
  /** Whether the service's unit is installed. */
  installed: boolean;
}

const systemctl = (...args: string[]): InstallStep => ({ kind: 'run', argv: ['systemctl', ...args] });

function installPlan(f: LinuxFacts): InstallStep[] {
  const fresh = `${LINUX_PATHS.program}.new`;
  const old = `${LINUX_PATHS.program}.old`;
  return [
    { kind: 'say', text: `Installing the ${APP_DISPLAY_NAME} agent ${APP_VERSION} as the service ${USER}.` },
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
    ...PROGRAM_PARTS.map((part): InstallStep => ({
      kind: 'copy',
      from: `${f.download}/${part}`,
      to: `${fresh}/${part}`,
    })),
    ...(f.installed ? [{ kind: 'move', from: LINUX_PATHS.program, to: old } as const] : []),
    { kind: 'remove', path: LINUX_PATHS.program }, // a program left by an install that ended before its unit
    { kind: 'move', from: fresh, to: LINUX_PATHS.program },
    { kind: 'remove', path: old },
    { kind: 'write', path: LINUX_PATHS.unit, text: systemdUnit(), mode: 0o644 },
    { kind: 'write', path: LINUX_PATHS.command, text: linuxWrapper(), mode: 0o755 },
    systemctl('daemon-reload'),
    systemctl('enable', `${USER}.service`),
    systemctl('restart', `${USER}.service`), // with no phrase yet, its condition keeps it stopped
    {
      kind: 'say',
      text: f.joined
        ? `Installed and started. ${USER} status says how it is.`
        : `Installed. Next: ${USER} join, then sudo systemctl start ${USER}.`,
    },
  ];
}

function uninstallPlan(f: LinuxFacts): InstallStep[] {
  const forgotten: InstallStep[] = [
    { kind: 'remove', path: LINUX_PATHS.folder },
    ...(f.userExists ? [{ kind: 'run', argv: ['userdel', USER] } as const] : []),
    { kind: 'say', text: `Removed the ${APP_DISPLAY_NAME} agent, its folder and its user.` },
  ];
  const kept: InstallStep[] = [
    {
      kind: 'say',
      text: `Removed the ${APP_DISPLAY_NAME} agent. Its replica stays in ${LINUX_PATHS.folder}, with the user ${USER}: uninstall again to forget it.`,
    },
  ];
  return [
    ...(f.installed ? [systemctl('disable', '--now', `${USER}.service`)] : []),
    // forget asks the person, as the agent's user: root is refused by the folder's owner check
    ...(f.joined
      ? [
          {
            kind: 'run',
            argv: ['runuser', '-u', USER, '--', node, agent, 'forget', '--dir', LINUX_PATHS.folder],
          } as const,
        ]
      : []),
    { kind: 'remove', path: LINUX_PATHS.unit },
    systemctl('daemon-reload'),
    { kind: 'remove', path: LINUX_PATHS.command },
    { kind: 'remove', path: LINUX_PATHS.program },
    { kind: 'ifMissing', path: phrase, then: forgotten, otherwise: kept },
  ];
}

/** [AGENT-43] What `install` or `uninstall` does on Linux, from the machine's facts. */
export const linuxPlan = (command: InstallCommand, facts: LinuxFacts): InstallStep[] =>
  command === 'install' ? installPlan(facts) : uninstallPlan(facts);
