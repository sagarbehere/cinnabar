// [AGENT-43] Every command an install runs or writes for the service names the installation's folder, never the
// person's environment's (`CINNABAR_AGENT_DIR`, which a trial sets): every plan of both systems, for every machine's facts.
// The one command that is the person's, not the service's, is the wrapper's `connect`, which names no folder ([AGENT-47]).
import { describe, expect, it } from 'vitest';
import { DOWNLOAD_LAYOUT } from './layout';
import { LINUX_PATHS, linuxPlan, type LinuxFacts } from './linux';
import { macPaths, macPlan, type MacFacts } from './macos';
import { INSTALL_COMMANDS, type InstallStep } from './steps';

const HOME = '/Users/sam';

/** Every combination of a plan's yes-or-no facts. */
function everyCombination<K extends string>(keys: readonly K[]): Record<K, boolean>[] {
  return keys.reduce<Record<K, boolean>[]>(
    (all, key) =>
      all.flatMap((f) => [
        { ...f, [key]: false },
        { ...f, [key]: true },
      ]),
    [{} as Record<K, boolean>],
  );
}

/** A plan's steps, those inside its conditions too. */
const flat = (steps: readonly InstallStep[]): InstallStep[] =>
  steps.flatMap((s) => (s.kind === 'ifMissing' ? [s, ...flat(s.then), ...flat(s.otherwise)] : [s]));

/** [AGENT-47] The wrapper's case running `connect` as the person who runs it: theirs, on no folder of the service's. */
const PERSONS = /^\s*connect\) exec /;

/** The commands in a plan that run the agent: each step's argv, and each line of a file it writes that runs it. */
function agentCommands(steps: readonly InstallStep[]): string[] {
  const runs = steps.filter((s) => s.kind === 'run').map((s) => s.argv.join(' '));
  const written = steps.flatMap((s) => {
    if (s.kind !== 'write') return [];
    // a launchd plist: its program's arguments as one command
    const args = s.text.match(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/);
    if (args) return [[...args[1]!.matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1]).join(' ')];
    return s.text.split('\n').filter((line) => !line.trimStart().startsWith('#') && !PERSONS.test(line));
  });
  // the agent, or the Mac service's launcher, which runs it with the arguments it was given (ADR 259)
  return [...runs, ...written].filter(
    (c) => c.includes(DOWNLOAD_LAYOUT.agent) || c.includes(DOWNLOAD_LAYOUT.serviceLauncher),
  );
}

/** Whether a command names `folder` as its `--dir`, quoted or not. */
const namesFolder = (command: string, folder: string) =>
  [folder, `'${folder}'`, `"${folder}"`].some((f) => command.includes(`--dir ${f}`));

describe('[AGENT-43] the folder every install command names', () => {
  it('sees a command without it, in a step and in a written file, and one that names it', () => {
    expect(agentCommands([{ kind: 'run', argv: ['node', `/p/${DOWNLOAD_LAYOUT.agent}`, 'forget'] }])).toHaveLength(1);
    expect(agentCommands([{ kind: 'run', argv: [`/p/${DOWNLOAD_LAYOUT.serviceLauncher}`, 'serve'] }])).toHaveLength(1);
    expect(namesFolder(`node /p/${DOWNLOAD_LAYOUT.agent} forget`, '/f')).toBe(false);
    expect(namesFolder(`exec node /p/${DOWNLOAD_LAYOUT.agent} "$@" --dir '/f g'`, '/f g')).toBe(true);
    // the person's connect alone is left out, not another case that runs the agent
    const wrapper = (line: string): InstallStep => ({ kind: 'write', path: '/w', text: line, mode: 0o755 });
    expect(agentCommands([wrapper(`  connect) exec "$NODE" /p/${DOWNLOAD_LAYOUT.agent} "$@" ;;`)])).toEqual([]);
    expect(agentCommands([wrapper(`  status) exec "$NODE" /p/${DOWNLOAD_LAYOUT.agent} "$@" ;;`)])).toHaveLength(1);
  });

  it('on the Mac and on Linux, in every plan, every command running the agent names the installation’s folder', () => {
    const plans: { name: string; steps: InstallStep[]; folder: string }[] = [];
    for (const command of INSTALL_COMMANDS) {
      for (const f of everyCombination(['phrase', 'joined', 'loaded'] as const)) {
        const facts: MacFacts = { download: '/d', home: HOME, uid: 501, path: '', ...f };
        plans.push({
          name: `mac ${command} ${JSON.stringify(f)}`,
          steps: flat(macPlan(command, facts)),
          folder: macPaths(HOME).folder,
        });
      }
      for (const f of everyCombination(['userExists', 'phrase', 'joined', 'installed'] as const)) {
        const facts: LinuxFacts = { download: '/d', systemd: true, ...f }; // a plan is made only where systemd runs
        plans.push({
          name: `linux ${command} ${JSON.stringify(f)}`,
          steps: flat(linuxPlan(command, facts)),
          folder: LINUX_PATHS.folder,
        });
      }
    }
    const without = plans.flatMap((p) =>
      agentCommands(p.steps)
        .filter((c) => !namesFolder(c, p.folder))
        .map((c) => `${p.name}: ${c}`),
    );
    expect(without).toEqual([]);
    expect(plans.some((p) => agentCommands(p.steps).length > 0)).toBe(true); // the plans run the agent at all
  });
});
