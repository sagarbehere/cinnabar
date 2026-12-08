// [AGENT-43] `install.mjs`, the download's installer: run by its `install.sh` (which has checked the download first),
// and by the installed command for `uninstall`. It only wires: the arguments and the machine's facts read, the plan
// made and done. It holds nothing of the agent but its names, since it runs as root on Linux.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_SYSTEM_USER } from '@cinnabar/core/app-info';
import { applyPlan, processMachine } from './apply';
import { LINUX_PATHS, linuxPlan, type LinuxFacts } from './linux';
import { macPaths, macPlan } from './macos';
import { installArgs, type InstallCommand, type InstallStep } from './steps';

/** Whether the system has a user called `name` (`id` says no by its exit code 1). */
function userExists(name: string): boolean {
  try {
    execFileSync('id', ['-u', name], { stdio: 'ignore' });
    return true;
  } catch (error) {
    if ((error as { status?: unknown }).status === 1) return false;
    throw error;
  }
}

const fail = (message: string): never => {
  process.stderr.write(`install: ${message}\n`);
  process.exit(2);
};

/** Whether launchd has `label` loaded for the person (`launchctl print` says no by a failing exit code). */
function loaded(target: string): boolean {
  try {
    execFileSync('launchctl', ['print', target], { stdio: 'ignore' });
    return true;
  } catch (error) {
    if (typeof (error as { status?: unknown }).status === 'number') return false;
    throw error;
  }
}

/** The plan for this machine, from its facts; or why it can't be made here. */
function planHere(command: InstallCommand, download: string): InstallStep[] {
  const uid = process.getuid?.();
  if (process.platform === 'darwin') {
    if (uid === 0) fail(`on the Mac it runs as you, not as root: sh ${download}/install.sh`);
    const home = homedir();
    const paths = macPaths(home);
    if (command === 'install' && download === paths.program)
      fail('install from a download’s folder, not from the installed program.');
    return macPlan(command, {
      download,
      home,
      uid: uid!,
      phrase: existsSync(paths.phrase),
      joined: existsSync(paths.joined),
      loaded: loaded(`gui/${uid}/${paths.label}`),
      path: process.env['PERSON_PATH'] ?? process.env['PATH'] ?? '',
    });
  }
  if (process.platform !== 'linux') fail('the agent installs on Linux and macOS.');
  if (uid !== 0) fail(`on Linux it runs as root: sudo sh ${download}/install.sh`);
  if (command === 'install' && download === LINUX_PATHS.program)
    fail('install from a download’s folder, not from the installed program.');
  const facts: LinuxFacts = {
    download,
    userExists: userExists(AGENT_SYSTEM_USER),
    phrase: existsSync(`${LINUX_PATHS.folder}/phrase`),
    joined: existsSync(`${LINUX_PATHS.folder}/joined`),
    installed: existsSync(LINUX_PATHS.unit),
  };
  return linuxPlan(command, facts);
}

const asked = installArgs(process.argv.slice(2));
if ('problem' in asked) fail(asked.problem);
else {
  /** The download (or installed program) this runs from: `app/install.mjs` is in it. */
  const download = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const plan = planHere(asked.command, download);
  try {
    applyPlan(plan, {
      dryRun: asked.dryRun,
      machine: processMachine,
      say: (line) => void process.stdout.write(`${line}\n`),
    });
  } catch (error) {
    // the step that failed and how far it got, in the installer's own words rather than a stack
    process.stderr.write(`install: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
