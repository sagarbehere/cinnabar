// [UI-117] ADR 235 decision 8: *All open-source licences*, made from what the app ships.
import { describe, expect, it } from 'vitest';
import {
  cargoShipped,
  copyrightLines,
  installedPackage,
  licencesText,
  npmShipped,
  openSourceList,
  shippedPackages,
  type ShippedPackage,
} from '../../scripts/lib/licences';
import { findCargo } from '../../scripts/lib/format-rust';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../../scripts/lib/paths';

const MIT = (who: string, title = 'MIT License') =>
  `${title}\n\nCopyright (c) 2020 ${who}\n\nPermission is hereby granted, free of charge, to any person…\n`;

describe('the npm packages the app ships (ADR 235 decision 8)', () => {
  const lock = {
    packages: {
      'apps/app': { dependencies: { '@cinnabar/ui': '*', vue: '3' } },
      'packages/ui': { dependencies: { a: '1', 'node-only': '1' }, optionalDependencies: { 'other-platform': '1' } },
      'node_modules/@cinnabar/ui': { link: true, resolved: 'packages/ui' },
      'node_modules/vue': { version: '3.5.0', license: 'MIT', dependencies: { b: '2', c: '1' } },
      'node_modules/a': { version: '1.0.0', license: 'ISC', dependencies: { b: '1', c: '1' } },
      'node_modules/a/node_modules/b': { version: '1.0.0', license: 'MIT' }, // a's own copy
      'node_modules/b': { version: '2.0.0', license: 'MIT' },
      'node_modules/node-only': { version: '1.0.0', license: 'MIT' },
      'node_modules/other-platform': { version: '1.0.0', license: 'MIT', optional: true },
      'node_modules/vue/node_modules/c': { version: '1.0.0', license: 'MIT' }, // the same version as a's, nested twice
      'node_modules/a/node_modules/c': { version: '1.0.0', license: 'MIT' },
    },
  };
  const read = (path: string) => (path.endsWith('other-platform') ? null : [`text of ${path}`]);

  it('[UI-117] from the workspaces’ dependencies, each resolved as Node would (a nested copy first); a workspace followed, not listed; a skipped package and an uninstalled optional one left out', () => {
    const shipped = npmShipped(lock, ['apps/app'], read, ['node-only']);
    expect(shipped.map((p) => `${p.name}@${p.version} ${p.licence}`).sort()).toEqual([
      'a@1.0.0 ISC',
      'b@1.0.0 MIT',
      'b@2.0.0 MIT',
      'c@1.0.0 MIT', // once, though installed twice
      'vue@3.5.0 MIT',
    ]);
    expect(shipped.find((p) => p.name === 'a')?.texts).toEqual(['text of node_modules/a']);
  });

  it('[UI-117] a dependency the lockfile can’t resolve stops the build, unless it is optional', () => {
    const broken = { packages: { 'apps/app': { dependencies: { missing: '1' } } } };
    expect(() => npmShipped(broken, ['apps/app'], read)).toThrow('apps/app needs missing');
    const optional = { packages: { 'apps/app': { optionalDependencies: { missing: '1' } } } };
    expect(npmShipped(optional, ['apps/app'], read)).toEqual([]);
    const uninstalled = {
      packages: { 'apps/app': { dependencies: { x: '1' } }, 'node_modules/x': { version: '1.0.0' } },
    };
    expect(() => npmShipped(uninstalled, ['apps/app'], () => null)).toThrow("node_modules/x isn't installed");
  });
});

describe('the crates the shell ships (ADR 235 decision 8)', () => {
  it('[UI-117] from the root crate through normal dependencies; build and dev ones, and the root itself, left out', () => {
    const pkg = (id: string) => ({
      id,
      name: id,
      version: '1.0.0',
      license: 'MIT',
      manifest_path: `/src/${id}/Cargo.toml`,
    });
    const dep = (pkg: string, kind: string | null) => ({ pkg, dep_kinds: [{ kind }] });
    const meta = {
      packages: ['app', 'serde', 'serde_derive', 'cc', 'proptest'].map(pkg),
      resolve: {
        root: 'app',
        nodes: [
          { id: 'app', deps: [dep('serde', null), dep('cc', 'build'), dep('proptest', 'dev')] },
          { id: 'serde', deps: [dep('serde_derive', null)] },
          { id: 'serde_derive', deps: [] },
          { id: 'cc', deps: [] },
          { id: 'proptest', deps: [] },
        ],
      },
    };
    const shipped = cargoShipped(meta, (dir) => [`text in ${dir}`]);
    expect(shipped.map((p) => p.name).sort()).toEqual(['serde', 'serde_derive']);
    expect(shipped.find((p) => p.name === 'serde')?.texts).toEqual(['text in /src/serde']);
  });
});

describe('the list (ADR 235 decision 8)', () => {
  const pkg = (name: string, texts: string[], licence = 'MIT'): ShippedPackage => ({
    name,
    version: '1.0.0',
    licence,
    texts,
  });

  it('[UI-117] each distinct text once, its copyright lines lifted out to its packages; one differing only in its title, spacing or case is the same text', () => {
    const list = openSourceList([
      pkg('zeta', [MIT('Zeta Ltd')]),
      pkg('alpha', [MIT('Alpha Inc', 'The MIT License (MIT)')]),
      pkg('beta', [MIT('Beta').toUpperCase().replace('PERMISSION', 'Permission')]),
      pkg('gamma', ['Apache License\nVersion 2.0\n…', MIT('Gamma')], 'MIT OR Apache-2.0'),
      pkg('delta', [], 'Zlib'),
      pkg('eta', [MIT('Eta One'), MIT('Eta Two', 'The MIT License')]), // two files of one text
    ]);
    expect(list.groups.map((g) => g.packages.map((p) => p.name))).toEqual([
      ['alpha', 'beta', 'eta', 'gamma', 'zeta'], // the most packages first, each group by name; eta once
      ['gamma'],
    ]);
    expect(list.groups[0]?.text).not.toContain('Copyright');
    expect(list.groups[0]?.packages[0]?.copyright).toEqual(['Copyright (c) 2020 Alpha Inc']);
    expect(list.groups[0]?.packages[2]?.copyright).toEqual([
      'Copyright (c) 2020 Eta One',
      'Copyright (c) 2020 Eta Two',
    ]);
    expect(list.unfiled).toEqual([{ name: 'delta', version: '1.0.0', licence: 'Zlib', copyright: [] }]);
  });

  it('[UI-117] copyright lines in their forms: "Copyright", "(c)", "©"; not a sentence that mentions copyright', () => {
    expect(
      copyrightLines(
        'Copyright 2019 A\n  (c) 2018 B\n© 2017 C\nThe above copyright notice shall be included\ncopyright (C) D',
      ),
    ).toEqual(['Copyright 2019 A', '(c) 2018 B', '© 2017 C', 'copyright (C) D']);
  });

  it('[UI-117] this repository: the web build lists Vue and Evolu with their texts, not the node-only adapters or the build tools; a native build adds the shell’s crates', () => {
    const web = shippedPackages({ native: false });
    const names = new Set(web.map((p) => p.name));
    for (const shipped of ['vue', '@evolu/common', '@tauri-apps/api', 'reka-ui'])
      expect(names.has(shipped), shipped).toBe(true);
    for (const notShipped of ['better-sqlite3', '@evolu/nodejs', 'vite', 'vitest', 'esbuild', 'typescript'])
      expect(names.has(notShipped), notShipped).toBe(false);
    expect(web.find((p) => p.name === 'vue')?.texts.join('')).toContain('Permission is hereby granted');
    // the notices of the code a package carries inside it: Evolu's SQLite, built to WebAssembly, ships its own
    expect(web.find((p) => p.name === '@evolu/sqlite-wasm')?.texts.length).toBeGreaterThan(1);
    const ids = web.map((p) => `${p.name}@${p.version}`);
    expect(ids.length).toBe(new Set(ids).size); // each package once
    if (findCargo(process.env, existsSync) === null) return; // a machine without Rust builds no native app
    const native = shippedPackages({ native: true, target: 'aarch64-apple-ios' });
    expect(native.some((p) => p.name === 'tauri')).toBe(true);
    expect(native.some((p) => p.name === 'cinnabar')).toBe(false); // the app's own crate
    const nativeIds = native.map((p) => `${p.name}@${p.version}`);
    expect(nativeIds.length).toBe(new Set(nativeIds).size);
  });
});

describe('[AGENT-42] the agent download’s licences', () => {
  it('[AGENT-42] reads a package as installed, its notices of the code it carries among its texts', () => {
    const evolu = installedPackage(join(REPO_ROOT, 'packages/storage/node_modules/@evolu/nodejs'));
    expect(evolu).toMatchObject({ name: '@evolu/nodejs', licence: 'MIT' });
    expect(evolu.texts.join('\n')).toMatch(/BearSSL/); // THIRD_PARTY_NOTICES.md: the SQLite's own
  });

  it('[AGENT-42] writes the list as text: a heading, each text once after its packages, then those without a file', () => {
    const list = openSourceList([
      { name: 'a', version: '1.0.0', licence: 'MIT', texts: [MIT('A')] },
      { name: 'b', version: '2.0.0', licence: 'MIT', texts: [MIT('B')] },
      { name: 'c', version: '3.0.0', licence: 'ISC', texts: [] },
    ]);
    const text = licencesText(list, 'Shipped');
    expect(text).toMatch(/^Shipped\n=======\n/);
    expect(text).toContain('- a 1.0.0 (MIT)\n  Copyright (c) 2020 A\n- b 2.0.0 (MIT)\n  Copyright (c) 2020 B\n');
    expect(text.match(/Permission is hereby granted/g)).toHaveLength(1);
    expect(text).toContain('Shipped without a licence file\n==============================\n\n- c 3.0.0 (ISC)');
  });
});
