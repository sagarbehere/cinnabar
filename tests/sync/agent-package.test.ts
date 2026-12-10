import { seedNewAccount } from '../../packages/core/src/views';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONTROL_PATH_MAX_BYTES } from '../../apps/agent/src/control';
import { installationFiles } from '../../apps/agent/src/installation';
import {
  bundleAgent,
  hostTarget,
  LAYOUT,
  NODE_CACHE,
  pinnedNode,
  stageTarget,
  thirdPartyText,
  writeArchive,
  type Bundled,
} from '../../scripts/lib/agent-package';
import { NODE_VERSION, nodeDownload } from '../../scripts/lib/node-pin';
import { buildFacts, projectLinks } from '../../scripts/lib/build-info';
import { AGENT_VERSION, versionText } from '../../packages/core/src/app-info';
import { testDir, testDirWithin } from '../setup/test-dir';
import { connectedClient, onFreePort, serveProcess } from './agent-process';
import { replicas, type Replicas } from './harness';

// [AGENT-42] ADR 250's *Amendment*: the download as it ships, run from a folder outside the repository with its own Node:
// the bundled agent joins an account another device made (Evolu's SQLite found where the download puts it), adds a
// token, serves, and answers a client over HTTP. Its Node is the pinned one from nodejs.org when packaging has kept it
// (`dist/agent-node`, checked by its hash); else this machine's, which must then be the pinned version, so the test
// stays offline. Every other file is the download's own. On a system the agent ships no download for, it doesn't run.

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

/** The host's download laid out in a test's folder, with the pinned Node (or this machine's): its folder, and what was bundled. */
async function hostDownload(): Promise<{ work: string; root: string; bundled: Bundled }> {
  const target = hostTarget()!; // the tests run only where the agent ships (`describe.skipIf`)
  const work = testDir('agent-package');
  const bundles = join(work, 'bundles');
  const bundled = await bundleAgent(bundles);
  const root = join(work, 'download');
  const pinned = existsSync(join(NODE_CACHE, nodeDownload(target).file));
  const node = pinned ? await pinnedNode(target, NODE_CACHE, join(work, 'node')) : thisMachinesNode(work);
  const thirdParty = thirdPartyText(bundled.packages, node.licence);
  // laid out under umask 002, as an Ubuntu user with a group of their own would: nothing their group may write
  const umask = process.umask(0o002);
  try {
    stageTarget({
      dir: root,
      target,
      bundled: bundles,
      node,
      thirdParty,
      link: !pinned, // the pinned Node copied in, as it ships; this machine's linked, never copied
    });
  } finally {
    process.umask(umask);
  }
  return { work, root, bundled };
}

/**
 * This machine's Node in place of the pinned one, which it must be: the version the download carries. Said on the
 * test's output, as the download then isn't quite what ships: `npm run agent:package` once keeps the pinned one.
 */
function thisMachinesNode(work: string): { bin: string; licence: string } {
  process.stderr.write(
    `agent-package test: this machine's Node stands in for the pinned one, not in ${NODE_CACHE} (npm run agent:package keeps it)\n`,
  );
  expect(process.version).toBe(`v${NODE_VERSION}`);
  const licence = join(work, 'LICENSE');
  writeFileSync(licence, 'Node’s licence, as the download carries it.\n');
  return { bin: process.execPath, licence };
}

describe.skipIf(hostTarget() === null)('[AGENT-42] the agent’s download', () => {
  // the agent's commands run under a umask that lets others read, so its own 077 is what keeps its files private
  let umask = 0;
  beforeAll(() => void (umask = process.umask(0o022)));
  afterAll(() => void process.umask(umask));
  it('[AGENT-42] runs with its own files: joins an account, serves it, and answers a client', async () => {
    const { work, root } = await hostDownload();
    // the project's licence and its exception, and every other one it carries: Node's, the SQLite's notices
    for (const file of [...LAYOUT.licences, LAYOUT.readme]) expect(existsSync(join(root, file)), file).toBe(true);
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
    expect(joined).toContain('Joined the account. This installation is “Packaged agent”.');
    expect(joined).not.toMatch(/createEvolu|leaderAcquired/); // Evolu's own lifecycle lines stay out of its words
    await onFreePort(dir);
    const token = join(work, 'claude.token');
    await agent(root, ['token', 'add', 'claude', '--preset', 'look', '--out', token, '--dir', dir]);

    const served = await serveProcess(join(root, LAYOUT.node), [join(root, LAYOUT.agent), 'serve', '--dir', dir], root);
    stopServe = async () => void (await served.stop());
    const help = await agent(root, ['help']);
    expect(help).toContain(`cinnabar-agent: ${versionText(AGENT_VERSION, buildFacts())}`); // the build compiled in, not "Development"
    const client = await connectedClient(served.address, readFileSync(token, 'utf8').trim());
    expect(client.getServerVersion()).toMatchObject({
      name: 'cinnabar',
      description: versionText(AGENT_VERSION, buildFacts()),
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
    // [AGENT-32] every file it wrote, Evolu's database among them, is its user's alone, whatever the umask was
    for (const name of readdirSync(dir)) {
      const s = lstatSync(join(dir, name));
      if (s.isFile()) expect(s.mode & 0o077, name).toBe(0);
    }
    // the log's first line names the build too
    expect(readFileSync(installationFiles(dir).log, 'utf8')).toContain(versionText(AGENT_VERSION, buildFacts()));
  });

  it('[AGENT-43] its installer holds only the install’s modules, the names and the folder’s owner, since it runs as root', async () => {
    const { bundled } = await hostDownload();
    // the folder's owner (`agentFolder`) names the Mac's default folder, and the commands' (`agentCommand`) writes a
    // command the installer shows; neither module runs anything when loaded
    const allowed = new Set([
      'packages/core/src/app-info.ts',
      'apps/agent/src/folder.ts',
      'apps/agent/src/command-text.ts',
    ]);
    const outside = bundled.installerInputs.filter(
      (input) => !input.startsWith('apps/agent/src/install/') && !allowed.has(input),
    );
    expect(outside).toEqual([]);
  });

  it('[AGENT-42] [AGENT-43] the archive it ships unpacks to a download whose install.sh runs: a dry run from the unpacked copy', async () => {
    const { work } = await hostDownload();
    const archive = join(work, 'download.tar.gz');
    writeArchive(archive, work, 'download');
    const unpacked = testDir('agent-unpacked');
    execFileSync('tar', ['-xzf', archive, '-C', unpacked]);
    const r = spawnSync('sh', [join(unpacked, 'download', LAYOUT.installScript), '--dry-run'], { encoding: 'utf8' });
    expect(`${r.stdout}${r.stderr}`).toMatch(
      process.platform === 'darwin'
        ? /^It would do this, and has done nothing:\n {2}say: Installing/
        : /^install: on Linux it runs as root/,
    );
  });

  it('[AGENT-43] install.sh refuses a download made for another machine, or one another user could have changed', async () => {
    const { root } = await hostDownload();
    const script = join(root, LAYOUT.installScript);
    const ran = (): { code: number | null; said: string } => {
      const r = spawnSync('sh', [script, '--dry-run'], { encoding: 'utf8' });
      return { code: r.status, said: `${r.stdout}${r.stderr}` };
    };
    writeFileSync(join(root, LAYOUT.target), 'linux-riscv64\n');
    expect(ran()).toMatchObject({ code: 1, said: expect.stringContaining('this download is for linux-riscv64') });
    writeFileSync(join(root, LAYOUT.target), `${hostTarget()}\n`);
    chmodSync(join(root, LAYOUT.agent), 0o664);
    expect(ran()).toMatchObject({
      code: 1,
      said: expect.stringContaining(
        `${join(root, LAYOUT.agent)} belongs to another user, or its group or others may write it`,
      ),
    });
    chmodSync(join(root, LAYOUT.agent), 0o644);
    // a Node that can't start here (musl, an older glibc) is refused with its own error, the installer never run
    const node = join(root, LAYOUT.node);
    const real = `${node}.real`;
    renameSync(node, real);
    writeFileSync(node, '#!/bin/sh\necho "GLIBC_2.28 not found" >&2\nexit 1\n', { mode: 0o755 });
    expect(ran()).toMatchObject({
      code: 1,
      said: expect.stringMatching(
        process.platform === 'darwin'
          ? /can't run on this system: GLIBC_2\.28 not found\n$/
          : /can't run on this system \(it needs glibc 2\.28 or later.*\): GLIBC_2\.28 not found\n$/,
      ),
    });
    rmSync(node);
    renameSync(real, node);
    // past its checks, the download's own Node runs the installer: a dry run lists the plan, and on Linux asks for root
    expect(ran().said).toMatch(
      process.platform === 'darwin'
        ? /^It would do this, and has done nothing:\n {2}say: Installing/
        : /^install: on Linux it runs as root/,
    );
  });
});
