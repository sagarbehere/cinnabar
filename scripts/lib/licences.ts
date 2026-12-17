// [UI-117] ADR 235 decision 8: Help → About → All open-source licences, made when the app is built from what it ships:
// npm's lockfile for the web page (from the shipped workspaces' own dependencies), `cargo metadata` for a native app's
// shell (its normal dependencies on the build's target). Each package's name, version and licence; each distinct licence
// text once, its copyright lines lifted out and listed with their packages.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { OpenSourceEntry, OpenSourceList } from '../../packages/core/src/app-info';
import { findCargo } from './cargo';
import { REPO_ROOT } from './download-files';

/** A shipped package and the texts of its licence files (none: it ships none). */
export interface ShippedPackage {
  name: string;
  version: string;
  licence: string;
  texts: readonly string[];
}

/** The workspaces whose code the app ships: the app and the packages it imports. */
const SHIPPED_WORKSPACES = ['apps/app', 'packages/core', 'packages/filter', 'packages/storage', 'packages/ui'];
/** Dependencies of a shipped workspace that the app never loads: storage's Node adapters, for tests and scripts alone. */
const NOT_SHIPPED: readonly string[] = ['@evolu/nodejs', 'better-sqlite3'];

/**
 * A file that holds a licence, or the notices a licence asks to pass on (Apache's NOTICE; the notices of code a package
 * carries inside it, as `@evolu/nodejs`'s SQLite carries BearSSL's and Monocypher's in `THIRD_PARTY_NOTICES.md`).
 */
const LICENCE_FILE = /^(licen[cs]e|copying|unlicense|notice|third[-_]party[-_]notices)/i;

/** The texts of the licence files in `dir`, in name order. */
function licenceTexts(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => LICENCE_FILE.test(f))
    .sort()
    .map((f) => readFileSync(join(dir, f), 'utf8'));
}

interface LockEntry {
  version?: string;
  license?: string;
  link?: boolean;
  resolved?: string;
  optional?: boolean;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

/** Where Node finds `name` from the package at `from` (a lockfile path): its own node_modules, then each one above it, the root's last. */
function resolveIn(packages: Readonly<Record<string, LockEntry>>, from: string, name: string): string | null {
  for (let at = from; ;) {
    const path = `${at ? `${at}/` : ''}node_modules/${name}`;
    if (packages[path]) return path;
    if (!at) return null;
    const above = at.lastIndexOf('/node_modules/');
    at = above >= 0 ? at.slice(0, above) : '';
  }
}

/**
 * The npm packages the app ships: from `roots` (workspace paths), their `dependencies` and `optionalDependencies`,
 * through every package reached, as the lockfile resolves them; a workspace linked in is followed but not listed (it is
 * the app's own); `skip` and an optional package not installed here are left out; two copies of one version are one.
 * `read` gives a package's licence texts, or null where it isn't installed (which stops the build unless it is optional).
 */
export function npmShipped(
  lock: { packages: Readonly<Record<string, LockEntry>> },
  roots: readonly string[],
  read: (path: string) => string[] | null,
  skip: readonly string[] = NOT_SHIPPED,
): ShippedPackage[] {
  const { packages } = lock;
  const listed = new Map<string, ShippedPackage>();
  const seen = new Set<string>();
  const walk = (from: string): void => {
    if (seen.has(from)) return;
    seen.add(from);
    const entry = packages[from];
    if (!entry) throw new Error(`the lockfile has no ${from}`);
    for (const name of Object.keys({ ...entry.dependencies, ...entry.optionalDependencies })) {
      if (skip.includes(name)) continue;
      const path = resolveIn(packages, from, name);
      if (path === null) {
        if (entry.optionalDependencies?.[name] !== undefined) continue; // an optional package for another platform
        throw new Error(`${from} needs ${name}, which the lockfile doesn't resolve`);
      }
      const found = packages[path]!;
      if (found.link) {
        walk(found.resolved ?? path); // a workspace: the app's own code
        continue;
      }
      const texts = read(path);
      if (texts === null) {
        if (found.optional) continue; // an optional package for another platform, not installed here
        throw new Error(`${path} isn't installed: run npm install`);
      }
      // two copies of one version (nested where Node needs them) are one package to the list
      listed.set(`${name}@${found.version ?? ''}`, {
        name,
        version: found.version ?? '',
        licence: found.license ?? '',
        texts,
      });
      walk(path);
    }
  };
  for (const root of roots) walk(root);
  return [...listed.values()];
}

interface CargoMetadata {
  packages: { id: string; name: string; version: string; license: string | null; manifest_path: string }[];
  resolve: { root: string; nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[] };
}

/** The crates the shell ships: from the root crate, through normal dependencies (not build or dev ones); the root is the app's own. */
export function cargoShipped(meta: CargoMetadata, read: (dir: string) => string[]): ShippedPackage[] {
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const stack = [meta.resolve.root];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) if (dep.dep_kinds.some((k) => k.kind === null)) stack.push(dep.pkg);
  }
  seen.delete(meta.resolve.root);
  return [...seen].map((id) => {
    const p = byId.get(id)!;
    return { name: p.name, version: p.version, licence: p.license ?? '', texts: read(dirname(p.manifest_path)) };
  });
}

/** A licence text's copyright lines ("Copyright (c) 2014 …", "© …"), each trimmed. */
export function copyrightLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^(copyright\b|\(c\)\s|©)/i.test(l));
}

/** A text without its copyright lines, trimmed: what two packages under the same licence share. */
const bodyOf = (text: string): string =>
  text
    .split('\n')
    .filter((l) => copyrightLines(l).length === 0)
    .join('\n')
    .trim();

/** A text's title line ("MIT License", "The MIT License (MIT)"): a short first line with no sentence in it. */
const TITLE = /^[^.,;:\n]{1,60}\n/;

/** Two bodies are one text when they differ only in their title line, spacing and case. */
const keyOf = (body: string): string => body.replace(TITLE, '').replace(/\s+/g, ' ').trim().toLowerCase();

const byName = (a: OpenSourceEntry, b: OpenSourceEntry): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : a.version > b.version ? 1 : 0;

/**
 * The list: each distinct licence text once, with the packages that ship it and their copyright lines (most packages
 * first); a package with two licence files under each; the packages that ship none apart, by name.
 */
export function openSourceList(shipped: readonly ShippedPackage[]): OpenSourceList {
  const groups = new Map<string, { text: string; packages: OpenSourceEntry[] }>();
  const unfiled: OpenSourceEntry[] = [];
  for (const p of shipped) {
    const entry = { name: p.name, version: p.version, licence: p.licence };
    if (p.texts.length === 0) unfiled.push({ ...entry, copyright: [] });
    for (const text of p.texts) {
      const body = bodyOf(text);
      const group = groups.get(keyOf(body)) ?? { text: body, packages: [] };
      const lines = copyrightLines(text);
      const already = group.packages.find((e) => e.name === p.name && e.version === p.version);
      // one package's two files of one text (LICENSE and LICENSE.md): listed once, their copyright lines together
      if (already) already.copyright = [...new Set([...already.copyright, ...lines])];
      else group.packages.push({ ...entry, copyright: [...new Set(lines)] });
      groups.set(keyOf(body), group);
    }
  }
  const sorted = [...groups.values()].map((g) => ({ ...g, packages: g.packages.sort(byName) }));
  sorted.sort((a, b) => b.packages.length - a.packages.length || (keyOf(a.text) < keyOf(b.text) ? -1 : 1));
  return { groups: sorted, unfiled: unfiled.sort(byName) };
}

/** A package's licence texts at `dir`, or null where it isn't installed (`npmShipped` skips that for an optional package, else stops). */
const installed = (dir: string): string[] | null => (existsSync(dir) ? licenceTexts(dir) : null);

/**
 * [UI-117] What this build ships: the web page's npm packages; for a native build (`target`, Tauri's
 * `TAURI_ENV_TARGET_TRIPLE`, or `native` with no target known), the shell's crates on that target too.
 */
export function shippedPackages(o: { native: boolean; target?: string | undefined }): ShippedPackage[] {
  const lock = JSON.parse(readFileSync(join(REPO_ROOT, 'package-lock.json'), 'utf8')) as Parameters<
    typeof npmShipped
  >[0];
  const npm = npmShipped(lock, SHIPPED_WORKSPACES, (path) => installed(join(REPO_ROOT, path)));
  if (!o.native) return npm;
  const cargo = findCargo(process.env, existsSync);
  if (!cargo) throw new Error('a native build lists its crates with cargo, which isn’t installed');
  const meta = JSON.parse(
    execFileSync(
      cargo,
      [
        'metadata',
        '--format-version',
        '1',
        '--locked',
        ...(o.target ? ['--filter-platform', o.target] : []),
        '--manifest-path',
        join(REPO_ROOT, 'apps/app/src-tauri/Cargo.toml'),
      ],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    ),
  ) as CargoMetadata;
  return [...npm, ...cargoShipped(meta, licenceTexts)];
}

/** [AGENT-42] The npm package installed at `dir`: its name, version and licence as its `package.json` says, and its texts. */
export function installedPackage(dir: string): ShippedPackage {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name?: string;
    version?: string;
    license?: string;
  };
  if (!manifest.name) throw new Error(`${dir}/package.json names no package`);
  return {
    name: manifest.name,
    version: manifest.version ?? '',
    licence: manifest.license ?? '',
    texts: licenceTexts(dir),
  };
}

/** A line of `=` under a heading, as long as it. */
const rule = (heading: string): string => `${heading}\n${'='.repeat(heading.length)}`;

/** An entry as the text names it: "zod 4.6.7 (MIT)", its copyright lines under it. */
const entryText = (e: OpenSourceEntry): string =>
  [`- ${e.name} ${e.version}${e.licence ? ` (${e.licence})` : ''}`, ...e.copyright.map((c) => `  ${c}`)].join('\n');

/**
 * [AGENT-42] The list as plain text, as a download carries it (`THIRD-PARTY-LICENSES.txt`): each licence text once,
 * after the packages that ship it with their copyright lines; then the packages that ship no licence file.
 */
export function licencesText(list: OpenSourceList, heading: string): string {
  const groups = list.groups.map((g) => [g.packages.map(entryText).join('\n'), '', g.text].join('\n'));
  const unfiled =
    list.unfiled.length === 0
      ? []
      : [`${rule('Shipped without a licence file')}\n\n${list.unfiled.map(entryText).join('\n')}`];
  return [rule(heading), ...groups, ...unfiled].join('\n\n' + '-'.repeat(72) + '\n\n') + '\n';
}
