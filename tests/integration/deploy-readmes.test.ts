// A stranger deploys from the READMEs: every flag a deploy script reads is named in its README. The scripts declare
// their flags in tables (`DEPLOY_FLAGS`, `RELAY_DEPLOY_FLAGS`) and read each through them, so a flag added to a table
// and not to its README fails here, and one read by hand beside the table fails too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEPLOY_FLAGS } from '../../scripts/lib/deploy-web';
import { RELAY_DEPLOY_FLAGS } from '../../scripts/lib/deploy-relay';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { AGENT_TARGETS, archiveName } from '../../scripts/lib/agent-package';
import { AGENT_RELEASE, releaseTag } from '../../scripts/lib/release-mac';
import { COMMAND_USAGE, GLOBAL_FLAGS } from '../../apps/agent/src/args';
import { DEFAULT_PORT } from '../../apps/agent/src/settings';
import { DEFAULT_CEILING } from '../../packages/core/src/agent/ceiling';
import links from '../../project-links.json';
import { DRY_RUN_FLAG, INSTALL_COMMANDS } from '../../apps/agent/src/install/steps';
import { macPaths } from '../../apps/agent/src/install/macos';
import { HOME_ZONE_NEEDED_TEXT } from '../../packages/core/src/settings';
import { AGENT_COMMAND, MCP_SERVER_NAME } from '../../packages/core/src/app-info';

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');

/** Flags read by their written name: `arg('--x')`, `argv.indexOf('--x')`, `argv.includes('--x')`, a hand reader's `take('--x')`. */
const readByHand = (code: string): string[] => [
  ...new Set([...code.matchAll(/\b(?:arg|take|indexOf|includes)\(\s*'(--[a-z][a-z-]*)'/g)].map((m) => m[1]!)),
];

const DEPLOYS = [
  {
    readme: 'infra/relay/README.md',
    flags: Object.values(RELAY_DEPLOY_FLAGS),
    code: ['scripts/deploy-relay.ts', 'scripts/lib/deploy-relay.ts'],
  },
  {
    readme: 'infra/web/README.md',
    flags: Object.values(DEPLOY_FLAGS),
    code: ['scripts/deploy-web.ts', 'scripts/lib/deploy-web.ts'],
  },
];

describe('the deploy READMEs name every flag their scripts read', () => {
  it('sees a flag read by its written name, and not an argument handed on to another tool', () => {
    expect(
      readByHand("take('--relay'); arg('--port', argv); argv.indexOf('--project'); argv.includes( '--dry' );"),
    ).toEqual(['--relay', '--port', '--project', '--dry']);
    expect(
      readByHand("['rev-parse', '--abbrev-ref', 'HEAD']; ['--project-name', name]; arg(DEPLOY_FLAGS.relay)"),
    ).toEqual([]);
  });

  it.each(DEPLOYS)(
    '$readme names each flag its script declares, and the script reads none beside its table',
    ({ readme, flags, code }) => {
      const text = read(readme);
      expect(flags.filter((flag) => !text.includes(flag))).toEqual([]);
      expect(readByHand(code.map(read).join('\n'))).toEqual([]);
    },
  );
});

/** [AGENT-31] A usage line's command name (its words before the first `<` or `[`) and the flags it names. */
const usageParts = (usage: string) => ({
  name: usage.split(/ [<[]/)[0]!,
  flags: [...usage.matchAll(/--[a-z][a-z-]*/g)].map((m) => m[0]),
});

/** The server each client configuration in a text names: the first key under `mcpServers` (JSON) or `mcp_servers` (YAML). */
const configuredServers = (text: string): string[] =>
  [...text.matchAll(/"mcpServers"\s*:\s*\{\s*"([^"]+)"|mcp_servers:\s*\n\s+([\w-]+):/g)].map((m) => (m[1] ?? m[2])!);

/** `s` matched as itself in a regular expression. */
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A command as the README names one: in code (`` `token add` ``) or typed (`cinnabar-agent token add`), not in prose. */
const namesCommand = (text: string, name: string) =>
  [`\``, `${AGENT_COMMAND} `].some((before) => new RegExp(`${escaped(before)}${escaped(name)}(?![\\w.-])`).test(text));

/**
 * [AGENT-31] [AGENT-43] What the README leaves out: a command or flag the agent or its installer reads (from their own
 * tables), or a value they hold (the port, the ceiling, the source).
 */
function readmeMissing(text: string): string[] {
  const commands = [...COMMAND_USAGE.map((u) => usageParts(u).name), ...INSTALL_COMMANDS];
  const flags = [...COMMAND_USAGE.flatMap((u) => usageParts(u).flags), DRY_RUN_FLAG, ...GLOBAL_FLAGS];
  const values = [`127.0.0.1:${DEFAULT_PORT}`, `${DEFAULT_CEILING} unless you set another`, links.source];
  return [
    ...new Set([
      ...commands.filter((c) => !namesCommand(text, c)),
      ...[...flags, ...values].filter((w) => !text.includes(w)),
    ]),
  ];
}

/** The commands the README's table of commands (its rows starting with a command in code) doesn't name. */
function tableMissing(text: string): string[] {
  const table = text
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .join('\n');
  return [...COMMAND_USAGE.map((u) => usageParts(u).name), ...INSTALL_COMMANDS].filter((c) => !namesCommand(table, c));
}

describe('[AGENT-31] [AGENT-43] the agent’s README, which every download carries', () => {
  const readme = read('apps/agent/README.md');

  it('reads a usage line’s name and flags, a command named in code, and each client configuration’s server', () => {
    expect(usageParts('token add <name> [--preset <preset>] [--remote]')).toEqual({
      name: 'token add',
      flags: ['--preset', '--remote'],
    });
    expect(usageParts('status')).toEqual({ name: 'status', flags: [] });
    expect(namesCommand('run `token add <name>`, or cinnabar-agent status', 'token add')).toBe(true);
    expect(namesCommand('run `token add <name>`, or cinnabar-agent status', 'status')).toBe(true);
    expect(namesCommand('a stop, a start and an update in the prose', 'update')).toBe(false);
    expect(namesCommand('run `install.sh`', 'install')).toBe(false); // a name's start isn't the name
    expect(configuredServers('{ "mcpServers": {\n "x": {} } }\nmcp_servers:\n  y:\n    url: z')).toEqual(['x', 'y']);
  });

  it('names every command and flag the agent and its installer read, and the values they hold', () => {
    expect(COMMAND_USAGE.length).toBeGreaterThan(10); // the table read, not an empty one
    expect(readmeMissing(readme)).toEqual([]);
    // and says what it lacks: a flag renamed, a command only in prose, the port changed
    const broken = readme
      .replaceAll('--phrase-stdin', '--phrase-in')
      .replaceAll('`bridge', 'bridge')
      .replaceAll('cinnabar-agent bridge', 'the bridge')
      .replaceAll(`:${DEFAULT_PORT}`, ':1');
    expect(readmeMissing(broken)).toEqual(['bridge', '--phrase-stdin', `127.0.0.1:${DEFAULT_PORT}`]);
  });

  it('[AGENT-31] lists every command in its table of commands, not only in its prose', () => {
    expect(tableMissing(readme)).toEqual([]);
    expect(tableMissing(readme.replace('| `port set <n>` |', '| port |'))).toEqual(['port set']);
  });

  it('shows client configurations that name the server as the agent does', () => {
    const servers = configuredServers(readme);
    expect(servers.length).toBeGreaterThanOrEqual(3); // Claude Code, Hermes, Claude Desktop
    expect(servers.filter((s) => s !== MCP_SERVER_NAME)).toEqual([]);
  });

  it('[AGENT-42] downloads each system’s file from an agent release, as the release names it, and lists the systems there are', () => {
    // the README's lines with `$v` and `$t` filled in, held to what release:agent publishes
    const urls = [...readme.matchAll(/curl -fLO "([^"]+)"/g)].map((m) => m[1]!);
    for (const t of AGENT_TARGETS) {
      const filled = urls.map((u) => u.replaceAll('$v', '0.1.0').replaceAll('$t', t));
      const release = `${links.source}/releases/download/${releaseTag(AGENT_RELEASE, '0.1.0')}/`;
      expect(filled).toEqual([`${release}${archiveName('0.1.0', t)}`, `${release}SHA256SUMS`]);
    }
    const listed = [...readme.matchAll(/`((?:darwin|linux)-[a-z0-9]+)`/g)].map((m) => m[1]!);
    expect([...new Set(listed)].sort()).toEqual([...AGENT_TARGETS].sort());
  });

  it('[AGENT-15] says the account needs a home time zone, in the words the tools refuse with', () => {
    expect(readme).toContain(HOME_ZONE_NEEDED_TEXT);
  });

  it('[AGENT-43] names the Mac service’s file where the install writes it', () => {
    expect(readme).toContain(`\`${macPaths('~').plist}\``);
  });

  it('[AGENT-43] its install.sh knows each system a download is made for, and no other', () => {
    const have = [...read('apps/agent/install.sh').matchAll(/\) have=([a-z0-9-]+) ;;/g)].map((m) => m[1]!);
    expect(have.sort()).toEqual([...AGENT_TARGETS].sort());
  });
});
