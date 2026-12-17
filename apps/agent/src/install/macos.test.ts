import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../../scripts/lib/temp-dir';
import { parseArgs } from '../args';
import { launchdPlist, LSREGISTER, macLauncher, macPaths, macPlan, type MacFacts } from './macos';
import { shellWord as q, stepText, type InstallStep } from './steps';

const HOME = '/Users/sam';
const facts = (o: Partial<MacFacts> = {}): MacFacts => ({
  download: '/Users/sam/Downloads/cinnabar-agent-1.0.0-darwin-arm64',
  home: HOME,
  uid: 501,
  phrase: false,
  joined: false,
  loaded: false,
  path: '/usr/bin:/bin',
  ...o,
});
const listed = (steps: readonly InstallStep[]) => steps.map((s) => stepText(s)).join('\n');
const FOLDER = '/Users/sam/Library/Application Support/Cinnabar Agent';
const APP = `${FOLDER}/program/Cinnabar Agent.app`;

describe('[AGENT-43] the agent on the Mac', () => {
  it('[AGENT-43] its places: the program in the installation’s folder, its launchd agent and logs, the command in ~/.local/bin', () => {
    expect(macPaths(HOME)).toMatchObject({
      folder: FOLDER,
      program: `${FOLDER}/program`,
      plist: '/Users/sam/Library/LaunchAgents/com.codemastery.cinnabar.agent.plist',
      logs: '/Users/sam/Library/Logs/Cinnabar Agent',
      command: '/Users/sam/.local/bin/cinnabar-agent',
      launcher: `${FOLDER}/program/bin/cinnabar-agent`,
      serviceApp: APP,
      service: `${APP}/Contents/MacOS/cinnabar-agent-service`,
    });
  });

  it('[AGENT-43] a first install: the program whole, the command, the plist loaded; it says how to join and to put the command on the PATH', () => {
    const plan = listed(macPlan('install', facts()));
    expect(plan).not.toContain('bootout'); // nothing loaded yet
    for (const part of ['node', 'app', 'native', 'Cinnabar Agent.app'])
      expect(plan).toContain(`copy: ${facts().download}/${part} → ${FOLDER}/program.new/${part}`);
    expect(plan).not.toContain('quarantine'); // Gatekeeper's check stays: the download's SQLite is notarized
    expect(plan).toContain(`link: /Users/sam/.local/bin/cinnabar-agent → ${FOLDER}/program/bin/cinnabar-agent`);
    expect(plan).toContain(
      'run: launchctl bootstrap gui/501 /Users/sam/Library/LaunchAgents/com.codemastery.cinnabar.agent.plist',
    );
    expect(plan).toContain(
      'say: Installed. Next: join your account (cinnabar-agent join), then connect your assistants (cinnabar-agent connect claude-code, or claude-desktop).',
    );
    expect(listed(macPlan('install', facts({ phrase: true })))).toContain(
      "say: Installed. A join didn't finish here. Next: join again with the same phrase (cinnabar-agent join), then connect your assistants",
    );
    expect(plan).toContain("/Users/sam/.local/bin isn't on your PATH");
    expect(listed(macPlan('install', facts({ path: '/Users/sam/.local/bin:/usr/bin' })))).not.toContain('PATH');
  });

  it('[AGENT-43] an update unloads it first and loads it again; never as root, never sudo', () => {
    const plan = listed(macPlan('install', facts({ phrase: true, joined: true, loaded: true })));
    expect(plan.split('\n').slice(1, 3)).toEqual([
      'run: launchctl bootout gui/501/com.codemastery.cinnabar.agent',
      // bootout returns before the process ends: the old service's lock is gone before the new one starts
      'wait, at most 30 s, until this fails: launchctl print gui/501/com.codemastery.cinnabar.agent',
    ]);
    expect(plan).toContain(`if ${FOLDER}/program is gone:\nelse:\n  move: ${FOLDER}/program → ${FOLDER}/program.old`);
    expect(plan).toContain('say: Installed and started.');
    expect(plan).not.toMatch(/sudo|chown/);
    expect(launchdPlist(HOME)).not.toContain('ProcessType'); // it answers the person's requests: never throttled
  });

  it('[AGENT-43] uninstall unloads it, offers forget, and removes everything only once forgotten', () => {
    const plan = listed(macPlan('uninstall', facts({ phrase: true, joined: true, loaded: true })));
    const lines = plan.split('\n');
    expect(lines.slice(0, 4)).toEqual([
      'run: launchctl bootout gui/501/com.codemastery.cinnabar.agent',
      // forget refuses while the service's process holds the lock, which outlives bootout's return
      'wait, at most 30 s, until this fails: launchctl print gui/501/com.codemastery.cinnabar.agent',
      'remove: /Users/sam/Library/LaunchAgents/com.codemastery.cinnabar.agent.plist',
      `run: ${q(`${FOLDER}/program/node/bin/node`)} ${q(`${FOLDER}/program/app/cinnabar-agent.mjs`)} forget --dir ${q(FOLDER)}`, // copied, it runs as shown
    ]);
    const [gone, kept] = plan.split('\nelse:\n');
    for (const removed of ['/Users/sam/.local/bin/cinnabar-agent', '/Users/sam/Library/Logs/Cinnabar Agent', FOLDER])
      expect(gone).toContain(`  remove: ${removed}\n`);
    expect(kept).not.toContain('remove:');
    // [AGENT-43] never joined: nothing of an account to lose, so its settings and Keychain items go without a question
    const unjoined = listed(macPlan('uninstall', facts()));
    expect(unjoined).not.toContain('bootout');
    // only when an install got as far as the program: one stopped before has nothing to forget it with
    expect(unjoined).toContain(
      `if ${FOLDER}/program/app/cinnabar-agent.mjs is gone:\nelse:\n  run: ${q(`${FOLDER}/program/node/bin/node`)} ${q(`${FOLDER}/program/app/cinnabar-agent.mjs`)} forget --yes --dir ${q(FOLDER)}`,
    );
  });

  it('[AGENT-43] [AGENT-47] install shows no client’s configuration: it ends with connect, a command that reads back as connect', () => {
    const plan = listed(macPlan('install', facts()));
    expect(plan).not.toMatch(/mcpServers|claude_desktop_config/);
    const joined = listed(macPlan('install', facts({ phrase: true, joined: true, loaded: true })));
    expect(joined.split('\n').at(-2)).toBe(
      'say: Installed and started. cinnabar-agent status says how it is. Next: connect your assistants (cinnabar-agent connect claude-code, or claude-desktop).',
    );
    for (const typed of plan.matchAll(/cinnabar-agent (connect [\w-]+)/g))
      expect(parseArgs(typed[1]!.split(' '))).toMatchObject({ command: { kind: 'connect' } });
  });

  it('[AGENT-43] the install registers the service’s app with Launch Services once it is in place, before launchd loads it', () => {
    const lines = listed(macPlan('install', facts({ phrase: true, joined: true, loaded: true }))).split('\n');
    const registered = lines.indexOf(`run: ${LSREGISTER} -f ${q(APP)}`);
    expect(registered).toBeGreaterThan(lines.indexOf(`move: ${FOLDER}/program.new → ${FOLDER}/program`));
    expect(registered).toBeLessThan(lines.findIndex((l) => l.startsWith('run: launchctl bootstrap')));
    expect(LSREGISTER).toBe(
      '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
    );
  });

  it('[AGENT-43] uninstall has Launch Services forget the app before the program goes, and only once forgotten', () => {
    const plan = listed(macPlan('uninstall', facts({ phrase: true, joined: true, loaded: true })));
    const [gone, kept] = plan.split('\nelse:\n');
    // registered first: `-u` fails on an app Launch Services doesn't know, which would leave uninstall stuck
    const unregister = `if ${APP} is gone:\n  else:\n    run: ${LSREGISTER} -f ${q(APP)}\n    run: ${LSREGISTER} -u ${q(APP)}\n`;
    expect(gone).toContain(unregister);
    expect(gone!.indexOf(unregister)).toBeLessThan(gone!.indexOf(`  remove: ${FOLDER}\n`));
    expect(kept).not.toContain('lsregister'); // the program, and its app, stay while the installation isn't forgotten
  });

  it('[AGENT-43] the plist is one launchd reads: serve kept alive while joined, restarted after 10 s, its output in the logs', () => {
    const plist = launchdPlist(HOME);
    expect(plist).toContain(`<key>PathState</key>\n    <dict>\n      <key>${FOLDER}/joined</key>\n      <true/>`);
    expect(plist).not.toContain('RunAtLoad'); // unjoined, it never starts
    // the app's launcher, which runs the program's Node on the agent; the app named, so Login Items names it
    expect(plist).toContain(
      `<key>ProgramArguments</key>\n  <array>\n    <string>${APP}/Contents/MacOS/cinnabar-agent-service</string>\n    <string>serve</string>`,
    );
    expect(plist).not.toContain('node/bin/node');
    if (process.platform !== 'darwin') return; // plutil is macOS's
    const dir = tempDir('plist');
    onTestFinished(() => dir[Symbol.dispose]());
    const file = join(dir.path, 'agent.plist');
    writeFileSync(file, launchdPlist("/Users/O'Brien & <co>"));
    expect(spawnSync('plutil', ['-lint', file], { encoding: 'utf8' }).status).toBe(0);
    const read = JSON.parse(
      spawnSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' }).stdout,
    ) as {
      ProgramArguments: string[];
      AssociatedBundleIdentifiers: string[];
    };
    expect(read.ProgramArguments).toEqual([
      "/Users/O'Brien & <co>/Library/Application Support/Cinnabar Agent/program/Cinnabar Agent.app/Contents/MacOS/cinnabar-agent-service",
      'serve',
      '--dir',
      "/Users/O'Brien & <co>/Library/Application Support/Cinnabar Agent",
    ]);
    expect(read.AssociatedBundleIdentifiers).toEqual(['com.codemastery.cinnabar.agent']);
  });

  it('[AGENT-43] the command runs the installed agent, a home with a quote in it too; install from a download', () => {
    const launcher = macLauncher("/Users/o'brien");
    expect(launcher).toContain(
      `exec '/Users/o'\\''brien/Library/Application Support/Cinnabar Agent/program/node/bin/node'`,
    );
    const ran = spawnSync('sh', ['-c', launcher, 'cinnabar-agent', 'install'], { encoding: 'utf8' });
    expect(ran).toMatchObject({ status: 2, stderr: expect.stringContaining('install or update from a download') });
    // the folder the service serves, never one of the person's own, which no service would start on
    expect(launcher).toContain(`"$@" --dir '/Users/o'\\''brien/Library/Application Support/Cinnabar Agent'`);
    const dir = spawnSync('sh', ['-c', launcher, 'cinnabar-agent', 'status', '--dir=/tmp/x'], { encoding: 'utf8' });
    expect(dir).toMatchObject({ status: 2, stderr: expect.stringContaining("this installation's folder is") });
  });
});
