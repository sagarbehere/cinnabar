import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../args';
import { LINUX_PATHS, linuxPlan, linuxRefusal, linuxWrapper, systemdUnit, type LinuxFacts } from './linux';
import { stepText, type InstallStep } from './steps';

const facts = (o: Partial<LinuxFacts> = {}): LinuxFacts => ({
  download: '/home/sam/cinnabar-agent-1.0.0-linux-x64',
  userExists: false,
  phrase: false,
  joined: false,
  installed: false,
  systemd: true,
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
    // whatever an earlier install left, moved aside when the step is reached
    expect(plan).toContain(
      'if /opt/cinnabar-agent is gone:\nelse:\n  move: /opt/cinnabar-agent → /opt/cinnabar-agent.old',
    );
    expect(plan).toContain('write: /etc/systemd/system/cinnabar-agent.service (0644)');
    expect(plan).toContain('write: /usr/local/bin/cinnabar-agent (0755)');
    expect(plan).toMatch(
      /run: systemctl daemon-reload\nrun: systemctl enable cinnabar-agent.service\nrun: systemctl restart cinnabar-agent.service/,
    );
    // [AGENT-47] what comes next in order: the service starts only once joined, and the assistant works once it runs
    expect(plan).toContain(
      'say: Installed. Next: join your account (cinnabar-agent join), then sudo systemctl start cinnabar-agent, then connect your assistants (cinnabar-agent connect claude-code).',
    );
    // a join that didn't finish (its phrase, no mark): finished by joining again
    expect(listed(linuxPlan('install', facts({ phrase: true })))).toContain(
      "say: Installed. A join didn't finish here. Next: join again with the same phrase (cinnabar-agent join), then sudo systemctl start cinnabar-agent, then connect",
    );
    for (const typed of plan.matchAll(/cinnabar-agent (connect [\w-]+)/g))
      expect(parseArgs(typed[1]!.split(' '))).toMatchObject({ command: { kind: 'connect' } });
    expect(plan).not.toContain('claude-desktop'); // the Mac's alone
  });

  it('[AGENT-43] an update keeps the user, stops the service, moves the old program aside and removes it once the new one is in', () => {
    const plan = listed(linuxPlan('install', facts({ userExists: true, phrase: true, joined: true, installed: true })));
    expect(plan).not.toContain('useradd');
    const order = [
      // ADR 256: the old service stopped before its program is replaced, so no new command runs beside it
      'else:\n  run: systemctl stop cinnabar-agent.service',
      'move: /opt/cinnabar-agent → /opt/cinnabar-agent.old',
      'move: /opt/cinnabar-agent.new → /opt/cinnabar-agent',
      'remove: /opt/cinnabar-agent.old',
    ];
    const at = order.map((line) => plan.lastIndexOf(line));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(plan).toContain(
      'say: Installed and started. cinnabar-agent status says how it is. Next: connect your assistants (cinnabar-agent connect claude-code).',
    );
  });

  it('[AGENT-43] uninstall stops the service, offers forget as the agent’s user, and removes everything only once forgotten', () => {
    const plan = listed(
      linuxPlan('uninstall', facts({ userExists: true, phrase: true, joined: true, installed: true })),
    );
    expect(plan.split('\n')[0]).toBe('run: systemctl disable --now cinnabar-agent.service');
    expect(plan.split('\n')[1]).toBe(
      'run: runuser -u cinnabar-agent -- /opt/cinnabar-agent/node/bin/node /opt/cinnabar-agent/app/cinnabar-agent.mjs forget --dir /var/lib/cinnabar-agent',
    );
    const [gone, kept] = plan.split('\nelse:\n');
    for (const removed of [
      '/etc/systemd/system/cinnabar-agent.service',
      '/usr/local/bin/cinnabar-agent',
      '/opt/cinnabar-agent',
      '/var/lib/cinnabar-agent',
    ])
      expect(gone).toContain(`  remove: ${removed}\n`);
    expect(gone).toContain('  run: userdel cinnabar-agent');
    // a forget declined keeps the program and its command, so it can still be forgotten and uninstalled
    expect(kept).not.toContain('remove:');
    expect(kept).toContain('forget it with cinnabar-agent forget, then sudo cinnabar-agent uninstall.');
    const unjoined = listed(linuxPlan('uninstall', facts({ installed: false })));
    expect(unjoined).not.toContain('runuser');
    expect(unjoined).not.toContain('systemctl disable');
  });

  it('[AGENT-43] an update interrupted between its two moves can run again: nothing to move aside is no failure', () => {
    const plan = listed(linuxPlan('install', facts({ userExists: true, installed: true })));
    expect(plan).toContain(
      'if /opt/cinnabar-agent is gone:\nelse:\n  move: /opt/cinnabar-agent → /opt/cinnabar-agent.old',
    );
  });

  it('[AGENT-43] the unit: its user, its folder, started only once joined, sandboxed, without hiding /proc from Node', () => {
    const unit = systemdUnit();
    for (const line of [
      'User=cinnabar-agent',
      'ConditionPathExists=/var/lib/cinnabar-agent/joined',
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
    expect(unit).not.toMatch(/ProcSubset|IPAddressDeny/); // Node reads more of /proc than its processes; the relay is on the network
  });

  it('[AGENT-43] the command: every command as the agent’s user on its folder, uninstall as root, a folder of one’s own refused', () => {
    const wrapper = linuxWrapper();
    expect(wrapper).toMatch(/^#!\/bin\/sh\n/);
    expect(wrapper).toContain(
      'exec sudo -u cinnabar-agent -- "$NODE" /opt/cinnabar-agent/app/cinnabar-agent.mjs "$@" --dir /var/lib/cinnabar-agent',
    );
    expect(wrapper).toContain('exec sudo "$NODE" /opt/cinnabar-agent/app/install.mjs uninstall "$@"');
    // root switches with runuser, before sudo is reached: a system worked on as root may have no sudo
    const asRoot =
      'exec runuser -u cinnabar-agent -- "$NODE" /opt/cinnabar-agent/app/cinnabar-agent.mjs "$@" --dir /var/lib/cinnabar-agent';
    expect(wrapper).toContain(`if [ "$(id -u)" = 0 ]; then PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH ${asRoot}; fi`);
    expect(wrapper.indexOf(asRoot)).toBeLessThan(wrapper.indexOf('exec sudo -u cinnabar-agent'));
    const ran = (...args: string[]) =>
      spawnSync('sh', ['-c', wrapper, 'cinnabar-agent', ...args], { encoding: 'utf8' });
    expect(ran('status', '--dir', '/home/sam/agent')).toMatchObject({
      status: 2,
      stderr: expect.stringContaining('this installation’s folder is /var/lib/cinnabar-agent'.replace('’', "'")),
    });
    // a file the agent's user writes is one the person's client can't read: only standard output
    for (const out of [['--out', '/home/sam/token'], ['--out=/home/sam/token'], ['--out']])
      expect(ran('token', 'add', 'hermes', '--preset', 'look', ...out)).toMatchObject({
        status: 2,
        stderr: expect.stringContaining('give --out -'),
      });
  });

  it('[AGENT-47] the command runs connect, given first, as the person on no folder; given later, as the agent’s user', () => {
    const wrapper = linuxWrapper();
    // a stand-in Node that says who runs it and with what, in place of the installed one
    const shown = wrapper.replace(/^NODE=.*$/m, 'NODE=echo');
    const ran = (...args: string[]) => spawnSync('sh', ['-c', shown, 'cinnabar-agent', ...args], { encoding: 'utf8' });
    expect(ran('connect', 'claude-code', '--preset', 'look')).toMatchObject({
      status: 0,
      stdout: '/opt/cinnabar-agent/app/cinnabar-agent.mjs connect claude-code --preset look\n',
    });
    // not first: it goes where every other command does, as the agent's user, which connect itself refuses
    expect(wrapper).toContain('  connect) exec "$NODE" /opt/cinnabar-agent/app/cinnabar-agent.mjs "$@" ;;');
    expect(wrapper.indexOf('connect)')).toBeLessThan(wrapper.indexOf('exec sudo -u cinnabar-agent'));
  });

  it('[AGENT-43] install refuses, in words and before any step, a system that isn’t running systemd; uninstall refuses nothing new', () => {
    expect(linuxRefusal('install', facts({ systemd: false }))).toMatch(
      /^this system isn’t running systemd.*systemd=true/,
    );
    expect(linuxRefusal('install', facts())).toBeNull();
    expect(linuxRefusal('uninstall', facts({ systemd: false, installed: true }))).toBeNull();
  });

  it('[AGENT-43] the program is made readable and runnable by everyone, others writing nothing, after its copy and before it moves in', () => {
    const plan = listed(linuxPlan('install', facts())).split('\n');
    const modes = plan.indexOf("run: chmod -R 'a+rX,go-w' /opt/cinnabar-agent.new");
    expect(modes).toBeGreaterThan(plan.findLastIndex((l) => l.startsWith('copy:')));
    expect(modes).toBeLessThan(plan.indexOf('move: /opt/cinnabar-agent.new → /opt/cinnabar-agent'));
  });
});
