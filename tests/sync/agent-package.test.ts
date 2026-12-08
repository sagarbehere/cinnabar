import { seedNewAccount } from '../../packages/core/src/views';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTROL_PATH_MAX_BYTES } from '../../apps/agent/src/control';
import { bundleAgent, hostTarget, LAYOUT, stageTarget, thirdPartyText } from '../../scripts/lib/agent-package';
import { buildFacts, projectLinks } from '../../scripts/lib/build-info';
import { versionText } from '../../packages/core/src/app-info';
import { testDir, testDirWithin } from '../setup/test-dir';
import { connectedClient, onFreePort, serveProcess } from './agent-process';
import { replicas, type Replicas } from './harness';

// [AGENT-42] ADR 250's *Amendment*: the download as it ships, run from a folder outside the repository with its own Node:
// the bundled agent joins an account another device made (Evolu's SQLite found where the download puts it), adds a
// token, serves, and answers a client over HTTP. Node is linked to this machine's (the same pinned version) rather than
// copied, so the test stays offline; every other file is the download's own.

let sync: Replicas | undefined;
let stopServe: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stopServe?.();
  await sync?.close();
  [sync, stopServe] = [undefined, undefined];
});

/** The packaged agent run with `args`, `input` on its standard input; resolves with what it printed once it ends. */
function agent(root: string, args: readonly string[], input = ''): Promise<string> {
  const child = spawn(join(root, LAYOUT.node), [join(root, LAYOUT.agent), ...args], { cwd: root });
  let printed = '';
  child.stdout.on('data', (d: Buffer) => (printed += d.toString()));
  child.stderr.on('data', (d: Buffer) => (printed += d.toString()));
  child.stdin.end(input);
  return new Promise((resolve, reject) =>
    child.on('close', (code) =>
      // once its output is read whole, not at its exit
      code === 0 ? resolve(printed) : reject(new Error(`${args[0]} ended (${code}): ${printed}`)),
    ),
  );
}

describe('[AGENT-42] the agent’s download', () => {
  it('[AGENT-42] runs with its own files: joins an account, serves it, and answers a client', async () => {
    const target = hostTarget();
    if (target === null) throw new Error(`The agent ships for no system like ${process.platform}-${process.arch}.`);
    const work = testDir('agent-package');
    const bundle = join(work, 'bundle.mjs');
    const bundled = await bundleAgent(bundle);
    const root = join(work, 'download');
    const licence = join(work, 'LICENSE');
    writeFileSync(licence, 'Node’s licence, as the download carries it.\n');
    const thirdParty = thirdPartyText(bundled, licence);
    stageTarget({ dir: root, target, bundle, node: { bin: process.execPath, licence }, thirdParty, link: true });
    // the project's licence and its exception, and every other one it carries: Node's, the SQLite's notices
    for (const file of LAYOUT.licences) expect(existsSync(join(root, file)), file).toBe(true);
    const notices = readFileSync(join(root, LAYOUT.thirdParty), 'utf8');
    for (const shipped of ['- Node.js ', '- @evolu/nodejs ', 'BearSSL', 'Monocypher'])
      expect(notices).toContain(shipped);

    sync = await replicas(['mac']);
    await seedNewAccount(sync.devices['mac']!.ctx);
    await sync.devices['mac']!.task({ title: 'Plan trip' });
    await sync.settled();
    const dir = testDirWithin('agent-package', CONTROL_PATH_MAX_BYTES - '/control.sock'.length); // a socket's path is short
    const joined = await agent(
      root,
      ['join', '--dir', dir, '--name', 'Packaged agent', '--relay', sync.relay.url, '--phrase-stdin'],
      `${sync.mnemonic}\n`,
    );
    expect(joined).toContain('Joined the account as “Packaged agent”.');
    await onFreePort(dir);
    const token = join(work, 'claude.token');
    await agent(root, ['token', 'add', 'claude', '--preset', 'look', '--out', token, '--dir', dir]);

    const served = await serveProcess(join(root, LAYOUT.node), [join(root, LAYOUT.agent), 'serve', '--dir', dir], root);
    stopServe = async () => void (await served.stop());
    const help = await agent(root, ['help']);
    expect(help).toContain(`cinnabar-agent: ${versionText(buildFacts())}`); // the build compiled in, not "Development"
    const client = await connectedClient(served.address, readFileSync(token, 'utf8').trim());
    expect(client.getServerVersion()).toMatchObject({
      name: 'cinnabar',
      description: versionText(buildFacts()),
      websiteUrl: projectLinks().source,
    });
    const context = await client.callTool({ name: 'get_context', arguments: {} });
    expect(context.isError).toBeFalsy();
    // the account's own data, read through the download's SQLite: the home time zone the Mac seeded, and its views
    expect(context.structuredContent).toMatchObject({ zone: expect.any(String), token: { name: 'claude' } });
    const views = await client.callTool({ name: 'list_views', arguments: {} });
    expect((views.structuredContent as { views: unknown[] }).views.length).toBeGreaterThan(0);
    await client.close();
    expect(await served.stop()).toBe(0);
  });
});
