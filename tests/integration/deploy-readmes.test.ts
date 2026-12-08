// A stranger deploys from the READMEs: every flag a deploy script reads is named in its README. The scripts declare
// their flags in tables (`DEPLOY_FLAGS`, `RELAY_DEPLOY_FLAGS`) and read each through them, so a flag added to a table
// and not to its README fails here, and one read by hand beside the table fails too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEPLOY_FLAGS } from '../../scripts/lib/deploy-web';
import { RELAY_DEPLOY_FLAGS } from '../../scripts/lib/deploy-relay';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { COMMAND_USAGE } from '../../apps/agent/src/args';
import { DRY_RUN_FLAG, INSTALL_COMMANDS } from '../../apps/agent/src/install/steps';
import { MCP_SERVER_NAME } from '../../packages/core/src/app-info';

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

describe('[AGENT-31] [AGENT-43] the agent’s README, which every download carries', () => {
  const readme = read('apps/agent/README.md');

  it('reads a usage line’s name and flags, and each client configuration’s server, in JSON and in YAML', () => {
    expect(usageParts('token add <name> [--preset <preset>] [--remote]')).toEqual({
      name: 'token add',
      flags: ['--preset', '--remote'],
    });
    expect(usageParts('status')).toEqual({ name: 'status', flags: [] });
    expect(configuredServers('{ "mcpServers": {\n "x": {} } }\nmcp_servers:\n  y:\n    url: z')).toEqual(['x', 'y']);
  });

  it('names every command and flag the agent and its installer read, from their own tables', () => {
    const named = COMMAND_USAGE.map(usageParts);
    expect(named.length).toBeGreaterThan(10); // the table read, not an empty one
    const missing = [
      ...named.flatMap(({ name, flags }) => [name, ...flags]),
      ...INSTALL_COMMANDS,
      DRY_RUN_FLAG,
      '--dir',
    ].filter((word) => !readme.includes(word));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('shows client configurations that name the server as the agent does', () => {
    const servers = configuredServers(readme);
    expect(servers.length).toBeGreaterThanOrEqual(3); // Claude Code, Hermes, Claude Desktop
    expect(servers.filter((s) => s !== MCP_SERVER_NAME)).toEqual([]);
  });
});
