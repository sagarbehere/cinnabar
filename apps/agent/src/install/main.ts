// [AGENT-43] `install.mjs`, the download's installer: run by its `install.sh` (which has checked the download first),
// and by the installed command for `uninstall`. It only wires: the arguments and the machine's facts read, the plan
// made and done. It holds nothing of the agent but its names, since it runs as root on Linux.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_SYSTEM_USER } from '@cinnabar/core/app-info';
import { applyPlan, processMachine } from './apply';
import { LINUX_PATHS, linuxPlan, type LinuxFacts } from './linux';
import { installArgs } from './steps';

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

const asked = installArgs(process.argv.slice(2));
if ('problem' in asked) fail(asked.problem);
else {
  /** The download (or installed program) this runs from: `app/install.mjs` is in it. */
  const download = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (process.platform !== 'linux') fail('this installer runs on Linux.');
  if (process.getuid?.() !== 0) fail(`on Linux it runs as root: sudo sh ${download}/install.sh`);
  if (asked.command === 'install' && download === LINUX_PATHS.program)
    fail('install from a download’s folder, not from the installed program.');
  const facts: LinuxFacts = {
    download,
    userExists: userExists(AGENT_SYSTEM_USER),
    joined: existsSync(`${LINUX_PATHS.folder}/phrase`),
    installed: existsSync(LINUX_PATHS.unit),
  };
  try {
    applyPlan(linuxPlan(asked.command, facts), {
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
