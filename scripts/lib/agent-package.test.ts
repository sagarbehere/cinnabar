import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { testDir } from '../../tests/setup/test-dir';
import {
  AGENT_TARGETS,
  codesignArgs,
  notaryZipArgs,
  EVOLU_SQLITE_TARGETS,
  archiveName,
  evoluTargetOf,
  hostTarget,
  packageDirsOf,
  pinnedNode,
  sha256,
  archivesIn,
  freshStage,
  sha256Sums,
  shippedModes,
  tarArgs,
  tarKind,
  writeArchive,
} from './agent-package';
import { NODE_SHA256, NODE_VERSION } from './node-pin';

describe('[AGENT-42] the agent’s downloads', () => {
  it('[AGENT-42] names each target’s SQLite as Evolu’s loader does, glibc on Linux, and one Evolu ships', () => {
    expect(AGENT_TARGETS.map(evoluTargetOf)).toEqual(['darwin-arm64', 'linux-x64-gnu', 'linux-arm64-gnu']);
    for (const t of AGENT_TARGETS) expect(EVOLU_SQLITE_TARGETS).toContain(evoluTargetOf(t));
  });

  it('[AGENT-42] pins a Node download for every target, and knows the host’s', () => {
    expect(Object.keys(NODE_SHA256).sort()).toEqual([...AGENT_TARGETS].sort());
    expect(hostTarget('darwin', 'arm64')).toBe('darwin-arm64');
    expect(hostTarget('darwin', 'x64')).toBeNull();
    expect(hostTarget('win32', 'x64')).toBeNull();
    expect(archiveName('1.2.3', 'linux-arm64')).toBe('cinnabar-agent-1.2.3-linux-arm64.tar.gz');
  });

  it('[AGENT-42] lists the folders of the packages a bundle read, a nested copy apart, scoped ones whole, each once', () => {
    expect(
      packageDirsOf([
        'apps/agent/src/cli.ts',
        'node_modules/zod/v4/core/api.js',
        'node_modules/zod/index.js',
        'packages/storage/node_modules/@evolu/nodejs/dist/src/index.js',
        'node_modules/a/node_modules/b/index.js',
      ]),
    ).toEqual(['node_modules/a/node_modules/b', 'node_modules/zod', 'packages/storage/node_modules/@evolu/nodejs']);
  });

  it('[AGENT-42] refuses a Node download whose hash isn’t the pinned one, keeping nothing', async () => {
    const cache = testDir('agent-node');
    const into = testDir('agent-node-stage');
    await expect(
      pinnedNode('linux-x64', cache, into, async () => new TextEncoder().encode('not node')),
    ).rejects.toThrow(
      `node-v${NODE_VERSION}-linux-x64.tar.xz: its SHA-256 is ${sha256(new TextEncoder().encode('not node'))}, not the pinned`,
    );
    expect([readdirSync(cache), readdirSync(into)]).toEqual([[], []]);
  });

  it('[AGENT-42] checks a cached Node download on every use: one changed since is refused and deleted, never unpacked', async () => {
    const cache = testDir('agent-node');
    const into = testDir('agent-node-stage');
    const file = `node-v${NODE_VERSION}-linux-x64.tar.xz`;
    writeFileSync(join(cache, file), 'changed since it was checked');
    const download = vi.fn(async () => new Uint8Array());
    await expect(pinnedNode('linux-x64', cache, into, download)).rejects.toThrow(`${file}: its SHA-256 is`);
    expect(download).not.toHaveBeenCalled(); // the cached one was read, and refused
    expect([readdirSync(cache), readdirSync(into)]).toEqual([[], []]);
  });

  it('[AGENT-42] writes an archive owned by root, without extended attributes or macOS metadata', () => {
    const dir = testDir('agent-archive');
    const folder = join(dir, 'cinnabar-agent-test');
    mkdirSync(join(folder, 'app'), { recursive: true, mode: 0o775 });
    writeFileSync(join(folder, 'app/a.mjs'), 'x', { mode: 0o664 });
    writeFileSync(join(folder, 'run'), 'x', { mode: 0o775 });
    if (process.platform === 'darwin')
      execFileSync('xattr', ['-w', 'com.apple.quarantine', 'test', join(folder, 'run')]);
    const outside = join(dir, 'outside');
    writeFileSync(outside, 'x', { mode: 0o600 });
    symlinkSync(outside, join(folder, 'linked'));
    shippedModes(folder);
    expect(statSync(outside).mode & 0o777).toBe(0o600); // a link's target isn't the download's to change
    expect(lstatSync(join(folder, 'linked')).isSymbolicLink()).toBe(true);
    expect(
      [
        statSync(join(folder, 'app')).mode,
        statSync(join(folder, 'app/a.mjs')).mode,
        statSync(join(folder, 'run')).mode,
      ].map((m) => m & 0o777),
    ).toEqual([0o755, 0o644, 0o755]);
    const out = join(dir, 'test.tar.gz');
    writeArchive(out, dir, 'cinnabar-agent-test');
    const listing = execFileSync('tar', ['-tvzf', out], { encoding: 'utf8' });
    expect(listing).not.toMatch(/\._|LIBARCHIVE|SCHILY/); // no AppleDouble files or extended-attribute headers
    for (const line of listing.trim().split('\n')) expect(line).toMatch(/\broot\s+root\b|\b0\s+0\b/);
    const unpacked = join(dir, 'unpacked');
    mkdirSync(unpacked);
    execFileSync('tar', ['-xzf', out, '-C', unpacked]);
    expect(existsSync(join(unpacked, 'cinnabar-agent-test/app/a.mjs'))).toBe(true);
    // the attribute set on the packed file didn't travel (macOS adds its own provenance to what this process unpacks)
    if (process.platform === 'darwin')
      expect(execFileSync('xattr', [join(unpacked, 'cinnabar-agent-test/run')], { encoding: 'utf8' })).not.toContain(
        'quarantine',
      );
  });

  it('[AGENT-42] asks each tar for root as the owner and no metadata in its own words', () => {
    expect(tarKind('bsdtar 3.5.3 - libarchive 3.7.4')).toBe('bsd');
    expect(tarKind('tar (GNU tar) 1.35')).toBe('gnu');
    expect(tarArgs('bsd', 'o.tar.gz', '/p', 'f')).toEqual([
      '-czf',
      'o.tar.gz',
      '--uid',
      '0',
      '--gid',
      '0',
      '--uname',
      'root',
      '--gname',
      'root',
      '--no-mac-metadata',
      '--no-xattrs',
      '--no-acls',
      '-C',
      '/p',
      'f',
    ]);
    expect(tarArgs('gnu', 'o.tar.gz', '/p', 'f')).toEqual([
      '-czf',
      'o.tar.gz',
      '--owner=0',
      '--group=0',
      '--numeric-owner',
      '--sort=name',
      '--no-xattrs',
      '--no-acls',
      '-C',
      '/p',
      'f',
    ]);
  });

  it('[AGENT-42] writes SHA256SUMS as sha256sum -c reads it', () => {
    const dir = testDir('agent-sums');
    writeFileSync(join(dir, 'a.tar.gz'), 'a');
    expect(sha256Sums([join(dir, 'a.tar.gz')])).toBe(`${sha256(new TextEncoder().encode('a'))}  a.tar.gz\n`);
  });

  it('[AGENT-42] a run for one target keeps the others’ downloads, and the sums cover every one there', () => {
    const dir = testDir('agent-archives');
    for (const t of ['linux-x64', 'darwin-arm64'] as const) writeFileSync(join(dir, archiveName('1.2.3', t)), t);
    mkdirSync(join(dir, 'stage', 'left'), { recursive: true }); // an earlier run's staging
    expect(readdirSync(freshStage(dir))).toEqual([]); // a run's own folder made empty …
    expect(existsSync(join(dir, archiveName('1.2.3', 'linux-x64')))).toBe(true); // … the other downloads kept
    writeFileSync(join(dir, archiveName('1.2.2', 'linux-arm64')), 'an older version'); // not this version's
    expect(archivesIn(dir, '1.2.3').map((f) => f.slice(dir.length + 1))).toEqual([
      archiveName('1.2.3', 'darwin-arm64'),
      archiveName('1.2.3', 'linux-x64'),
    ]);
  });

  it('[AGENT-42] signs a Mac download’s SQLite as notarization asks: the Developer ID, the hardened runtime, a timestamp', () => {
    expect(codesignArgs('/d/native/darwin-arm64/evolu.node', 'Developer ID Application: Sam (TEAM)')).toEqual([
      '--force',
      '--options',
      'runtime',
      '--timestamp',
      '--sign',
      'Developer ID Application: Sam (TEAM)',
      '/d/native/darwin-arm64/evolu.node',
    ]);
    expect(notaryZipArgs('/d/evolu.node', '/s/n.zip')).toEqual([
      '-c',
      '-k',
      '--keepParent',
      '/d/evolu.node',
      '/s/n.zip',
    ]);
  });
});
