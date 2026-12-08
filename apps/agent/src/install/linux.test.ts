import { describe, expect, it } from 'vitest';
import { LINUX_PATHS, linuxPlan, linuxWrapper, systemdUnit, type LinuxFacts } from './linux';
import { stepText, type InstallStep } from './steps';

const facts = (o: Partial<LinuxFacts> = {}): LinuxFacts => ({
  download: '/home/sam/cinnabar-agent-1.0.0-linux-x64',
  userExists: false,
  joined: false,
  installed: false,
  ...o,
});
/** A plan as `--dry-run` lists it. */
const listed = (steps: readonly InstallStep[]) => steps.map((s) => stepText(s)).join('\n');

describe('[AGENT-43] the agent on Linux', () => {
  it('[AGENT-43] a first install: its user, its folder, the program whole before the old moves aside, the unit and the command', () => {
    const plan = listed(linuxPlan('install', facts()));
    expect(plan).toContain(
      'run: useradd --system --user-group --no-create-home --home-dir /var/lib/cinnabar-agent --shell /usr/sbin/nologin cinnabar-agent',
    );
    expect(plan).toContain("folder: /var/lib/cinnabar-agent (0700, cinnabar-agent's)");
    for (const part of ['node', 'app', 'native'])
      expect(plan).toContain(
        `copy: /home/sam/cinnabar-agent-1.0.0-linux-x64/${part} → /opt/cinnabar-agent.new/${part}`,
      );
    expect(plan.indexOf('copy:')).toBeLessThan(plan.indexOf('move: /opt/cinnabar-agent.new → /opt/cinnabar-agent'));
    expect(plan).not.toContain('move: /opt/cinnabar-agent → /opt/cinnabar-agent.old'); // nothing installed yet
    expect(plan).toContain('write: /etc/systemd/system/cinnabar-agent.service (0644)');
    expect(plan).toContain('write: /usr/local/bin/cinnabar-agent (0755)');
    expect(plan).toMatch(
      /run: systemctl daemon-reload\nrun: systemctl enable cinnabar-agent.service\nrun: systemctl restart cinnabar-agent.service/,
    );
    expect(plan).toContain('say: Installed. Next: cinnabar-agent join, then sudo systemctl start cinnabar-agent.');
  });

  it('[AGENT-43] an update keeps the user, moves the old program aside and removes it once the new one is in', () => {
    const plan = listed(linuxPlan('install', facts({ userExists: true, joined: true, installed: true })));
    expect(plan).not.toContain('useradd');
    const order = [
      'move: /opt/cinnabar-agent → /opt/cinnabar-agent.old',
      'move: /opt/cinnabar-agent.new → /opt/cinnabar-agent',
      'remove: /opt/cinnabar-agent.old',
    ];
    const at = order.map((line) => plan.lastIndexOf(line));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(plan).toContain('say: Installed and started.');
  });

  it('[AGENT-43] uninstall stops the service, offers forget as the agent’s user, and removes the folder and user only once forgotten', () => {
    const plan = listed(linuxPlan('uninstall', facts({ userExists: true, joined: true, installed: true })));
    expect(plan.split('\n')[0]).toBe('run: systemctl disable --now cinnabar-agent.service');
    expect(plan).toContain(
      'run: runuser -u cinnabar-agent -- /opt/cinnabar-agent/node/bin/node /opt/cinnabar-agent/app/cinnabar-agent.mjs forget --dir /var/lib/cinnabar-agent',
    );
    expect(plan.indexOf('forget')).toBeLessThan(plan.indexOf('remove: /opt/cinnabar-agent\n'));
    expect(plan).toContain(
      'if /var/lib/cinnabar-agent/phrase is gone:\n  remove: /var/lib/cinnabar-agent\n  run: userdel cinnabar-agent',
    );
    expect(plan).toContain('else:\n  say: Removed the Cinnabar agent. Its replica stays in /var/lib/cinnabar-agent');
    const unjoined = listed(linuxPlan('uninstall', facts({ installed: false })));
    expect(unjoined).not.toContain('runuser');
    expect(unjoined).not.toContain('systemctl disable');
  });

  it('[AGENT-43] the unit: its user, its folder, started only once joined, sandboxed, without hiding /proc/stat from the lock', () => {
    const unit = systemdUnit();
    for (const line of [
      'User=cinnabar-agent',
      'ConditionPathExists=/var/lib/cinnabar-agent/phrase',
      'StateDirectory=cinnabar-agent',
      'StateDirectoryMode=0700',
      'ProtectSystem=strict',
      'ProtectHome=yes',
      'NoNewPrivileges=yes',
      'Restart=on-failure',
    ])
      expect(unit.split('\n')).toContain(line);
    expect(unit).toContain(
      `ExecStart=/opt/cinnabar-agent/node/bin/node /opt/cinnabar-agent/app/cinnabar-agent.mjs serve --dir ${LINUX_PATHS.folder}`,
    );
    expect(unit).not.toMatch(/ProcSubset|IPAddressDeny/); // the lock's `ps` needs /proc/stat; the relay is on the network
  });

  it('[AGENT-43] the command: every command as the agent’s user on its folder, uninstall as root, a folder of one’s own refused', () => {
    const wrapper = linuxWrapper();
    expect(wrapper).toMatch(/^#!\/bin\/sh\n/);
    expect(wrapper).toContain(
      'exec sudo -u cinnabar-agent -- "$NODE" /opt/cinnabar-agent/app/cinnabar-agent.mjs "$@" --dir /var/lib/cinnabar-agent',
    );
    expect(wrapper).toContain('exec sudo "$NODE" /opt/cinnabar-agent/app/install.mjs uninstall "$@"');
    expect(wrapper).toContain('--dir | --dir=*) echo');
  });
});
