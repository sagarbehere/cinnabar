// [AGENT-42] ADR 250's *Amendment*: the agent's download for each system and processor. The agent bundled into one ES
// module with everything it imports; Evolu's SQLite for the target alone, where Evolu's loader looks for it from the
// bundle; the pinned Node, checked by its hash; laid out in one folder and written as a `.tar.gz` that carries no
// owner, extended attribute or macOS metadata of the machine that made it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  lstatSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { build } from 'esbuild';
import { AGENT_SYSTEM_USER, APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { DOWNLOAD_LAYOUT } from '../../apps/agent/src/install/layout';
import { buildFacts, projectLinks } from './build-info';
import { installedPackage, licencesText, openSourceList } from './licences';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { NODE_VERSION, nodeDownload, type NodePlatform } from './node-pin';
import { AGENT_DIR, AGENT_SHIPPED, PROJECT_LICENCES, REPO_ROOT } from './download-files';
import { gatekeeperArgs, notarizeArgs, verifyArgs, type ReleaseKeys } from './mac-signing';
import { buildServiceApp } from './agent-service-app';
import { askPage } from './ask-page';

/** How long Node's download (tens of megabytes) may take before it is given up. */
const NODE_DOWNLOAD_MS = 5 * 60_000;

/** The systems and processors the agent ships for (the *Amendment*): Linux with glibc only, Node's own builds. */
export const AGENT_TARGETS = ['darwin-arm64', 'linux-x64', 'linux-arm64'] as const satisfies readonly NodePlatform[];
export type AgentTarget = (typeof AGENT_TARGETS)[number];

/** The `@evolu/nodejs` storage resolves, wherever npm put it: its entry is `dist/src/index.js`. */
const EVOLU_NODEJS = join(
  dirname(createRequire(join(REPO_ROOT, 'packages/storage/package.json')).resolve('@evolu/nodejs')),
  '../..',
);

/** Evolu's own naming of its SQLite builds (`NativeSqlite.js`, which its package doesn't export by name). */
const evoluNative = (await import(pathToFileURL(join(EVOLU_NODEJS, 'dist/src/NativeSqlite.js')).href)) as {
  nativeSqliteTargets: readonly string[];
  nativeSqliteTarget: (o: { platform: string; arch: string; isMusl: () => boolean }) => string | null;
};

/** Every target Evolu ships its SQLite for. */
export const EVOLU_SQLITE_TARGETS = evoluNative.nativeSqliteTargets;

/** Node's names for a target's system and processor. */
const systemOf = (target: AgentTarget) => {
  const [platform, arch] = target.split('-') as ['darwin' | 'linux', 'arm64' | 'x64'];
  return { platform, arch };
};

/** [AGENT-42] [AGENT-43] Whether `target` is a Mac's: its download carries the service's app, signed and notarized. */
export const isMacTarget = (target: AgentTarget): boolean => systemOf(target).platform === 'darwin';

/** The folder of Evolu's SQLite for `target`, as Evolu's own loader names it (glibc on Linux). */
export function evoluTargetOf(target: AgentTarget): string {
  const found = evoluNative.nativeSqliteTarget({ ...systemOf(target), isMusl: () => false });
  if (found === null) throw new Error(`@evolu/nodejs ships no SQLite for ${target}.`);
  return found;
}

/** The target this machine runs, or null when the agent ships for none like it. */
export function hostTarget(platform: string = process.platform, arch: string = process.arch): AgentTarget | null {
  return AGENT_TARGETS.find((t) => t === `${platform}-${arch}`) ?? null;
}

/** A download's name, and the folder it unpacks into. */
export const archiveName = (version: string, target: AgentTarget) => `${AGENT_SYSTEM_USER}-${version}-${target}.tar.gz`;
const archiveFolder = (version: string, target: AgentTarget) => `${AGENT_SYSTEM_USER}-${version}-${target}`;

/** Where each part sits in an unpacked download. */
export const LAYOUT = {
  ...DOWNLOAD_LAYOUT,
  licences: PROJECT_LICENCES,
  /** Every other package's licence and notices: Node's, and each npm package the bundle holds. */
  thirdParty: 'THIRD-PARTY-LICENSES.txt',
} as const;

/** The two bundles, by their place in the download, and their entry points. */
const ENTRIES = { [LAYOUT.agent]: 'apps/agent/src/cli.ts', [LAYOUT.installer]: 'apps/agent/src/install/main.ts' };

/** What bundling made: the folders of the npm packages bundled (for the licences), and what the installer holds. */
export interface Bundled {
  packages: string[];
  /** [AGENT-43] Every file the installer's bundle read, relative to the repository. */
  installerInputs: string[];
}

/**
 * Bundles the agent's command line and its installer into `outDir`'s `app/`: each one ES module, Node's own modules
 * left to Node. A CommonJS module inside (`ws`) reaches Node's through `require`, which an ES module lacks, so each
 * bundle makes one; `ws`'s optional native speed-ups stay out (it runs without them).
 */
export async function bundleAgent(outDir: string): Promise<Bundled> {
  const result = await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: Object.entries(ENTRIES).map(([out, entry]) => ({
      in: join(REPO_ROOT, entry),
      out: out.replace(/\.mjs$/, ''),
    })),
    outdir: outDir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: `node${NODE_VERSION}`, // the pinned Node the download carries
    metafile: true,
    logLevel: 'warning',
    banner: {
      js: "import { createRequire as cinnabarCreateRequire } from 'node:module'; const require = cinnabarCreateRequire(import.meta.url);",
    },
    external: ['bufferutil', 'utf-8-validate'],
    // [AGENT-42] which build this is and the project's links, as the app's own build compiles them in (`build.ts`)
    define: { __AGENT_BUILD__: JSON.stringify(buildFacts()), __AGENT_LINKS__: JSON.stringify(projectLinks()) },
  });
  const installer = Object.entries(result.metafile.outputs).find(([path]) => path.endsWith(LAYOUT.installer));
  if (!installer) throw new Error(`esbuild wrote no ${LAYOUT.installer}`);
  return {
    packages: packageDirsOf(Object.keys(result.metafile.inputs)).map((dir) => join(REPO_ROOT, dir)),
    installerInputs: Object.keys(installer[1].inputs).sort(),
  };
}

/** The folders of the npm packages among a bundle's input paths (relative to the repository), each once, sorted. */
export function packageDirsOf(inputs: readonly string[]): string[] {
  const dirs = inputs.flatMap((p) => {
    const m = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(p); // the last node_modules: a nested copy is its own
    return m ? [m[1]!] : [];
  });
  return [...new Set(dirs)].sort();
}

/**
 * [AGENT-42] The download's `THIRD-PARTY-LICENSES.txt`: Node's licence, and each bundled package's licence files and
 * notices (Evolu's SQLite's among them), each text once.
 */
export function thirdPartyText(packageDirs: readonly string[], nodeLicence: string): string {
  const node = { name: 'Node.js', version: NODE_VERSION, licence: 'MIT', texts: [readFileSync(nodeLicence, 'utf8')] };
  return licencesText(
    openSourceList([node, ...packageDirs.map(installedPackage)]),
    `Open-source software the ${APP_DISPLAY_NAME} agent ships`,
  );
}

/** Node for a target: its binary and licence. */
export interface NodeFiles {
  bin: string;
  licence: string;
}

/** Where the pinned Node's downloads are kept between runs: a git-ignored folder of the checkout. */
export const NODE_CACHE = join(REPO_ROOT, 'dist/agent-node');

/**
 * The pinned Node for `target`, unpacked fresh into `into`: its download is kept in `cache` (downloaded there once)
 * and checked against its pinned hash on every call, so nothing unchecked ships; one that differs is deleted and
 * refused, and the next call downloads it again.
 */
export async function pinnedNode(
  target: AgentTarget,
  cache: string,
  into: string,
  download: (url: string) => Promise<Uint8Array> = async (url) => {
    const read = async (response: Response) => new Uint8Array(await response.arrayBuffer());
    const answer = await askPage(url, { timeoutMs: NODE_DOWNLOAD_MS, read });
    if ('error' in answer) throw new Error(`${url}: ${answer.error}`);
    if (answer.status !== 200) throw new Error(`${url}: ${answer.status}`);
    return answer.body;
  },
): Promise<NodeFiles> {
  const pin = nodeDownload(target);
  const tarball = join(cache, pin.file);
  if (!existsSync(tarball)) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(tarball, await download(pin.url));
  }
  const found = sha256(readFileSync(tarball));
  if (found !== pin.sha256) {
    rmSync(tarball);
    throw new Error(`${pin.file}: its SHA-256 is ${found}, not the pinned ${pin.sha256}; refused.`);
  }
  const folder = pin.file.replace(/\.tar\.xz$/, '');
  rmSync(join(into, folder), { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  execFileSync('tar', ['-xJf', tarball, '-C', into, `${folder}/bin/node`, `${folder}/LICENSE`]);
  return { bin: join(into, folder, 'bin/node'), licence: join(into, folder, 'LICENSE') };
}

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** What a download is laid out from. `link`: Node linked, not copied (a test's folder, never a download). */
export interface StageInput {
  dir: string;
  target: AgentTarget;
  /** The folder `bundleAgent` wrote into. */
  bundled: string;
  node: NodeFiles;
  /** `THIRD-PARTY-LICENSES.txt`'s text (`thirdPartyText`). */
  thirdParty: string;
  link?: boolean;
}

/** Lays out a download's folder: Node, the agent, the target's SQLite and the licences, with the modes it ships with. */
export function stageTarget(o: StageInput): void {
  rmSync(o.dir, { recursive: true, force: true });
  const place = (from: string, to: string, link = false) => {
    const path = join(o.dir, to);
    mkdirSync(dirname(path), { recursive: true });
    if (link) symlinkSync(from, path);
    else copyFileSync(from, path);
  };
  place(o.node.bin, LAYOUT.node, o.link);
  for (const bundle of [LAYOUT.agent, LAYOUT.installer]) place(join(o.bundled, bundle), bundle);
  for (const shipped of AGENT_SHIPPED) place(join(REPO_ROOT, AGENT_DIR, shipped), shipped);
  writeFileSync(join(o.dir, LAYOUT.target), `${o.target}\n`);
  for (const licence of LAYOUT.licences) place(join(REPO_ROOT, licence), licence);
  writeFileSync(join(o.dir, LAYOUT.thirdParty), o.thirdParty);
  const sqlite = evoluTargetOf(o.target);
  place(join(EVOLU_NODEJS, 'dist/native', sqlite, 'evolu.node'), LAYOUT.sqlite(sqlite));
  // [AGENT-43] the Mac's app launchd starts the service from, so Login Items names it (ADR 259)
  const { arch } = systemOf(o.target);
  if (isMacTarget(o.target) && arch === 'arm64') buildServiceApp(o.dir, arch);
  chmodSync(o.dir, 0o755); // the folder itself too: made under the umask, which may let its group write
  shippedModes(o.dir);
}

/** Folders and programs 0755, other files 0644: nothing another user may write, whatever the umask was. */
export function shippedModes(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const s = lstatSync(path);
    if (s.isSymbolicLink()) continue; // a link's mode is its target's, which isn't the download's to change
    if (s.isDirectory()) {
      chmodSync(path, 0o755);
      shippedModes(path);
    } else if (s.isFile()) chmodSync(path, s.mode & 0o100 ? 0o755 : 0o644);
  }
}

/** Which `tar` this machine has: macOS's bsdtar, or GNU tar on Linux. */
export type TarKind = 'bsd' | 'gnu';
export const tarKind = (version: string): TarKind => (/bsdtar/.test(version) ? 'bsd' : 'gnu');

/**
 * `tar`'s arguments to write `folder` (inside `parent`) to `out`: owned by root, no extended attributes, ACLs or
 * macOS metadata (AppleDouble files), so the download carries nothing of the machine it was made on.
 */
export function tarArgs(kind: TarKind, out: string, parent: string, folder: string): string[] {
  const owner =
    kind === 'bsd'
      ? ['--uid', '0', '--gid', '0', '--uname', 'root', '--gname', 'root', '--no-mac-metadata']
      : ['--owner=0', '--group=0', '--numeric-owner', '--sort=name'];
  return ['-czf', out, ...owner, '--no-xattrs', '--no-acls', '-C', parent, folder];
}

/** Writes `parent/folder` as the download `out`. */
export function writeArchive(out: string, parent: string, folder: string): void {
  const kind = tarKind(execFileSync('tar', ['--version'], { encoding: 'utf8' }));
  execFileSync('tar', tarArgs(kind, out, parent, folder), { env: { ...process.env, COPYFILE_DISABLE: '1' } });
}

/** `SHA256SUMS`'s text for `files`, as `sha256sum -c` reads it. */
export const sha256Sums = (files: readonly string[]): string =>
  files.map((f) => `${sha256(readFileSync(f))}  ${basename(f)}\n`).join('');

/**
 * [AGENT-42] `dir`'s staging folder, made empty, for a run to lay its downloads out in: the downloads already in `dir`
 * (another target's, from an earlier run) stay.
 */
export function freshStage(dir: string): string {
  const stage = join(dir, 'stage');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  return stage;
}

/**
 * [AGENT-42] The downloads of `version` in `dir`, every target's that is there, in the targets' order: one run per
 * target (the Mac's signed, Linux's not) adds to the others, and `SHA256SUMS` covers them all.
 */
export const archivesIn = (dir: string, version: string): string[] =>
  AGENT_TARGETS.map((t) => join(dir, archiveName(version, t))).filter((f) => existsSync(f));

/**
 * [AGENT-42] `codesign`'s arguments to sign a Mac download's own native file (Evolu's SQLite, signed only ad hoc by its
 * build) with the release's Developer ID, the hardened runtime and a timestamp, as notarization asks. Gatekeeper
 * otherwise stops Node loading it on a question nobody running a service sees. The download's Node is the Node.js
 * project's own, signed and notarized already.
 */
export const codesignArgs = (file: string, identity: string): string[] => [
  '--force',
  '--options',
  'runtime',
  '--timestamp',
  '--sign',
  identity,
  file,
];

/** `ditto`'s arguments to put `file` in the zip notarization takes. */
export const notaryZipArgs = (file: string, zip: string): string[] => ['-c', '-k', '--keepParent', file, zip];

/** `spctl`'s arguments to assess an app as Gatekeeper would before running it. */
const appGatekeeperArgs = (app: string): string[] => ['--assess', '--type', 'execute', '--verbose', app];

/** A command and its arguments, as `execFileSync` takes them. */
export type Step = readonly [command: string, args: readonly string[]];

/** What a Mac download signs and notarizes, and the folder and zip it hands the notary, made in its staging. */
export interface MacSigned {
  /** Evolu's SQLite. */
  sqlite: string;
  /** [AGENT-43] The service's app (ADR 259). */
  app: string;
  /** A folder that doesn't exist yet, for copies of both, which the zip holds. */
  notarizing: string;
  zip: string;
}

/**
 * [AGENT-42] [AGENT-43] The steps that sign and notarize a Mac download's SQLite and its service's app, in their order:
 * the app's extended attributes cleared (`codesign` refuses a bundle with any), each signed with the release's
 * Developer ID and the hardened runtime, each signature checked as strictly as Apple will, copies of both zipped for the
 * notary in one submission, notarized, the app's ticket stapled to it (a bundle carries one, so Gatekeeper's first
 * check of it needs no network; a lone native file can't), and each assessed as a Mac that downloaded it would. The arguments are
 * `release:mac`'s, the Mac app's own.
 */
export const macSigningSteps = (o: MacSigned, keys: ReleaseKeys): Step[] => [
  ['xattr', ['-cr', o.app]],
  ['codesign', codesignArgs(o.sqlite, keys.identity)],
  ['codesign', codesignArgs(o.app, keys.identity)],
  ['codesign', verifyArgs(o.sqlite)],
  ['codesign', verifyArgs(o.app)],
  ['ditto', [o.sqlite, join(o.notarizing, basename(o.sqlite))]],
  ['ditto', [o.app, join(o.notarizing, basename(o.app))]],
  ['ditto', notaryZipArgs(o.notarizing, o.zip)],
  ['xcrun', notarizeArgs(o.zip, keys)],
  ['xcrun', ['stapler', 'staple', o.app]],
  ['spctl', gatekeeperArgs(o.sqlite)],
  ['spctl', appGatekeeperArgs(o.app)],
];

/**
 * [AGENT-42] Builds `targets`' downloads of `version` into `out`, each beside the others already there, and writes
 * `SHA256SUMS` over every download of `version` in `out`; a Mac download's SQLite and service app signed and notarized (`macSigning`,
 * needed when a Mac target is built). `agent:package` builds into `dist/agent`, `release:agent` every target into a
 * folder of its own.
 */
export async function buildDownloads(o: {
  targets: readonly AgentTarget[];
  out: string;
  version: string;
  macSigning: ((signed: MacSigned) => Step[]) | null;
  say: (line: string) => void;
}): Promise<string[]> {
  if (!o.macSigning && o.targets.some(isMacTarget))
    throw new Error('A Mac download is signed and notarized: its signing is needed.');
  const stage = freshStage(o.out);
  const bundles = join(stage, 'bundles');
  const bundled = await bundleAgent(bundles);
  const made: string[] = [];
  for (const target of o.targets) {
    const folder = archiveFolder(o.version, target);
    const node = await pinnedNode(target, NODE_CACHE, join(stage, 'node'));
    stageTarget({
      dir: join(stage, folder),
      target,
      bundled: bundles,
      node,
      thirdParty: thirdPartyText(bundled.packages, node.licence),
    });
    if (isMacTarget(target) && o.macSigning) {
      const signed: MacSigned = {
        sqlite: join(stage, folder, LAYOUT.sqlite(evoluTargetOf(target))),
        app: join(stage, folder, LAYOUT.serviceApp),
        notarizing: join(stage, 'notarizing'),
        zip: join(stage, 'notarize.zip'),
      };
      o.say('notarizing the SQLite and the service’s app (a few minutes)');
      for (const [command, args] of o.macSigning(signed)) execFileSync(command, args, { stdio: 'inherit' });
      rmSync(signed.zip);
      rmSync(signed.notarizing, { recursive: true });
      shippedModes(signed.app); // what signing and stapling wrote in the app was made under the umask
    }
    const archive = join(o.out, archiveName(o.version, target));
    writeArchive(archive, stage, folder);
    o.say(archive);
    made.push(archive);
  }
  writeFileSync(join(o.out, 'SHA256SUMS'), sha256Sums(archivesIn(o.out, o.version)));
  rmSync(stage, { recursive: true });
  return made;
}
