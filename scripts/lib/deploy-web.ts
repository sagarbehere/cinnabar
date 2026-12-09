/**
 * [SYNC-14] The web app's deploy to Cloudflare Pages (ADR 147 decision 1): what must hold before it, and the upload.
 * What is live is always a reviewed, pushed commit of `main`: nothing uncommitted, and a HEAD its upstream has, whose
 * full run passed, unless the owner overrides that with a reason (ADR 202, ADR 205).
 * [SYNC-23] And whether the build speaks the relay's Evolu protocol (ADR 153).
 */
import { STORED_FORMS_CHECKED_FLAG, storedFormsProblem } from './stored-forms';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { VERSION_PATH } from '../../infra/relay/refusals';
import { evoluVersion, type EvoluVersion } from '../../infra/relay/version';
import { arg } from './argv';
import { changedPaths, fileAt, git, isAncestor } from './git';
import { REPO_ROOT } from './paths';
import { fullRunPlanFor, passedFullRuns } from '../test-impact/analysis';
import { readRuns, type RunRecord } from '../test-impact/runlog';

/**
 * [SYNC-23] Where the app's @evolu/common is: as `packages/storage` resolves it, never `infra/relay`'s own install, which
 * the root's `postinstall` makes too (R-190).
 */
export const appEvoluPath = (): string =>
  createRequire(join(REPO_ROOT, 'packages/storage/package.json')).resolve('@evolu/common/local-first');

/** [SYNC-23] The Evolu protocol the app's build speaks. */
export const appProtocol = async (): Promise<number> =>
  ((await import(pathToFileURL(appEvoluPath()).href)) as { protocolVersion: number }).protocolVersion;

/** [SYNC-23] The app's Evolu: the protocol its build speaks and the @evolu/common `packages/storage` pins. */
export const appEvoluVersion = async (): Promise<EvoluVersion> =>
  evoluVersion(
    JSON.parse(readFileSync(join(REPO_ROOT, 'packages/storage/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    },
    await appProtocol(),
  );

/**
 * The flags the deploys read (`npm run deploy:web`, `deploy:relay`; the gate's in TestFlight's and the Mac release's
 * too), each read only by its name here, so the READMEs can be held to them (`tests/integration/deploy-readmes.test.ts`).
 */
export const DEPLOY_FLAGS = {
  project: '--project',
  relay: '--relay',
  withoutFullRun: '--without-full-run',
  storedFormsChecked: STORED_FORMS_CHECKED_FLAG,
} as const;

/** Wrangler, pinned exactly and run by `npx`: not a dependency of the repo (it brings a large runtime of its own). */
export const WRANGLER = 'wrangler@4.147.0';

export interface DeployState {
  /** The branch checked out (`git rev-parse --abbrev-ref HEAD`): Pages takes the upload as `main`'s production deployment. */
  branch: string;
  /** `git status --porcelain`: empty when nothing is uncommitted. */
  status: string;
  /** Whether HEAD is in its upstream (`git merge-base --is-ancestor HEAD @{u}`); null without an upstream. */
  headPushed: boolean | null;
}

/** This checkout's state, as `deployProblem` reads it. */
export function deployState(): DeployState {
  const upstream = git(['rev-parse', '--abbrev-ref', '@{u}'], { allowFail: true });
  return {
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    status: git(['status', '--porcelain']),
    headPushed: upstream === null ? null : isAncestor('HEAD', '@{u}'),
  };
}

/** Why `what` (the web app, a relay, the iOS app to TestFlight, the Mac app's release) can't be deployed from here, or null. */
export function deployProblem(
  s: DeployState,
  what: 'the web app' | 'the relay' | 'the iOS app' | 'the Mac app' | 'the agent',
): string | null {
  if (s.branch !== 'main')
    return `This is ${s.branch}: ${what} is deployed from main only, as its production deployment.`;
  if (s.status.trim())
    return 'There are uncommitted changes: commit and push them first, so what is live is a reviewed commit.';
  if (s.headPushed === null) return 'This branch has no upstream: push it first.';
  if (!s.headPushed) return 'HEAD isn’t pushed: push it first, so what is live is a reviewed commit.';
  return null;
}

/**
 * [SYNC-14] ADR 205: what lets a commit deploy. A full run passed on it, or on the last commit before it that changed
 * more than docs and a release's version bump (`commit`); or the owner's override, with its reason. The upload takes one (`wranglerArgs`), so no
 * deploy is made without asking.
 */
export type DeployGate = { kind: 'full-run'; commit: string } | { kind: 'override'; reason: string };

/** The reason from `--without-full-run "<reason>"`; null when it isn't given. A flag without a reason is refused. */
export function overrideArg(argv: readonly string[]): string | null {
  const needs = `Say why the deploy goes without a full run: ${DEPLOY_FLAGS.withoutFullRun} "<reason>".`;
  const reason = arg(DEPLOY_FLAGS.withoutFullRun, argv, { needs })?.trim();
  if (reason === undefined) return null;
  if (!reason) throw new Error(needs);
  return reason;
}

/**
 * [SYNC-14] The gate for deploying `sha`, from the full runs logged on this machine, or why there is none. The run's own
 * rule decides (`fullRunPlanFor`): nothing left to run, or only docs (docs/spec too: they change no build), since a run
 * that passed. An override deploys whatever the runs say.
 */
export function deployGate(
  sha: string,
  runs: readonly RunRecord[],
  git: Parameters<typeof fullRunPlanFor>[2],
  override: string | null,
): DeployGate | { problem: string } {
  if (override !== null) return { kind: 'override', reason: override };
  const { plan, since } = fullRunPlanFor(sha, passedFullRuns(runs, { whole: true }), git); // ADR 205's amendment
  if (plan !== 'full' && since !== null) return { kind: 'full-run', commit: since };
  return {
    problem: `No full run that skipped nothing passed on ${sha.slice(0, 7)} or on a commit before it that only docs or a version bump changed since: run \`npm run verify:commit\` and deploy once it passes, or say why not with --without-full-run "<reason>" (ADR 205).`,
  };
}

/** This checkout's gate for HEAD, from this machine's run log. */
export function headDeployGate(argv: readonly string[]): DeployGate | { problem: string } {
  const sha = git(['rev-parse', 'HEAD']);
  return deployGate(
    sha,
    readRuns(),
    {
      isAncestor: (a) => isAncestor(a, sha),
      pathsSince: (a) => changedPaths(a, sha).map((c) => c.path),
      fileAt: (rev, path) => fileAt(rev, path),
    },
    overrideArg(argv),
  );
}

/** What a deploy's first line says of its gate: the full run that lets it go, or the override and its reason. */
export const gateWords = (gate: DeployGate): string =>
  gate.kind === 'full-run'
    ? `the full run of ${gate.commit.slice(0, 7)} passed`
    : `WITHOUT a full run (${gate.reason})`;

/** The project name from `--project <name>`, which every deploy names (none is written in the repo); a flag without one throws. */
export const projectArg = (argv: readonly string[]): string | null =>
  arg(DEPLOY_FLAGS.project, argv, { needs: PROJECT_NEEDED }) ?? null;

/** What a deploy without its project says. */
export const PROJECT_NEEDED = `Name the Pages project: npm run deploy:web -- ${DEPLOY_FLAGS.project} <name>`;

/** Wrangler's arguments: a production deployment of branch `main`, named by the commit; an override's reason in its message, so Pages keeps it. */
export function wranglerArgs(o: {
  project: string;
  dir: string;
  commit: string;
  message: string;
  gate: DeployGate;
  /** [SYNC-14] The person's word that the stored forms ahead of the mark were checked, which the message keeps. */
  formsChecked: string | null;
}): string[] {
  const message = [
    o.message,
    ...(o.gate.kind === 'override' ? [`[deployed without a full run: ${o.gate.reason}]`] : []),
    ...(o.formsChecked ? [`[stored forms checked: ${o.formsChecked}]`] : []),
  ].join(' ');
  return [
    '--yes',
    WRANGLER,
    'pages',
    'deploy',
    o.dir,
    '--project-name',
    o.project,
    '--branch',
    'main',
    '--commit-hash',
    o.commit,
    '--commit-message',
    message,
    '--commit-dirty=false',
  ];
}

/** Where a relay's version is read, from `--relay <address>` (its `wss://` or `https://` form); null when none is named. */
export function relayVersionUrl(argv: readonly string[]): URL | null {
  const address = arg(DEPLOY_FLAGS.relay, argv, { needs: `Name the relay: ${DEPLOY_FLAGS.relay} wss://<host>` });
  if (address === undefined) return null;
  const url = new URL(address);
  const http = { 'wss:': 'https:', 'https:': 'https:', 'ws:': 'http:', 'http:': 'http:' }[url.protocol];
  if (!http) throw new Error(`--relay: not a relay's address: ${address}`);
  return new URL(VERSION_PATH, `${http}//${url.host}`);
}

/** The version a relay answered, or null when the answer isn't one (an older relay, another server). */
export function readEvoluVersion(body: unknown): EvoluVersion | null {
  if (typeof body !== 'object' || body === null) return null;
  const { protocol, evolu } = body as Record<string, unknown>;
  return Number.isInteger(protocol) && typeof evolu === 'string' ? { protocol: protocol as number, evolu } : null;
}

export type RelayAnswer = { version: EvoluVersion } | { problem: string } | null;

/**
 * What the relay's answer at `url` says: its version, or why it isn't one (another status, a page that isn't JSON, such
 * as a login page in front of the relay), which the deploy reports as not checked and goes on (ADR 153 decision 2).
 */
export function relayAnswer(url: URL, status: number, body: string): RelayAnswer {
  if (status < 200 || status > 299) return { problem: `${url.href} answered ${status} (a relay from before ADR 153?)` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (e) {
    return { problem: `${url.href} answered something other than JSON: ${(e as Error).message}` };
  }
  const version = readEvoluVersion(parsed);
  return version ? { version } : { problem: `${url.href} answered something other than a version` };
}

/**
 * What a deploy says about the relay against the app: a warning when they speak different protocols (the web app's deploy
 * goes on, ADR 153; the relay's stops: `relayVersionCheck`). The one wording for both deploys (R-363).
 */
export function relayCheck(
  build: EvoluVersion,
  relay: RelayAnswer,
): { level: 'ok' | 'note' | 'warning'; text: string } {
  if (relay === null)
    return { level: 'note', text: 'Not checked against a relay: name it with --relay wss://<host> (ADR 153).' };
  if ('problem' in relay) return { level: 'note', text: `Not checked against the relay: ${relay.problem}` };
  const { version } = relay;
  if (version.protocol !== build.protocol) {
    return {
      level: 'warning',
      text: `The relay speaks Evolu protocol ${version.protocol} (@evolu/common ${version.evolu}); the app speaks ${build.protocol} (@evolu/common ${build.evolu}). They won't sync until both match: update whichever is behind (infra/relay/README.md, Upgrading Evolu).`,
    };
  }
  if (version.evolu !== build.evolu)
    return {
      level: 'note',
      text: `The relay runs @evolu/common ${version.evolu}, the app ${build.evolu}: the same protocol (${build.protocol}), so they sync.`,
    };
  return {
    level: 'ok',
    text: `The relay speaks the app's Evolu protocol (${build.protocol}, @evolu/common ${build.evolu}).`,
  };
}

/** [SYNC-23] The relay's answer to `/version` at `url`, or why there is none (unreachable, refused, not a version). */
export async function askRelay(url: URL): Promise<RelayAnswer> {
  const reached = await fetch(url, { signal: AbortSignal.timeout(10_000) }).then(
    (response) => ({ response }),
    (e: unknown) => ({ problem: `${url.href}: ${e instanceof Error ? e.message : String(e)}` }),
  );
  if ('problem' in reached) return reached;
  return relayAnswer(url, reached.response.status, await reached.response.text());
}

/**
 * [SYNC-14] ADR 254 decision 3: the commit a web deploy's changed owners of stored forms are counted from: the newest
 * commit the person recorded as checked (`checked`) that comes after the mark's `tag` and is behind `head`, else the tag,
 * so a reason given once isn't asked again for the same changes.
 */
export function formsJudgedFrom(o: {
  tag: string;
  head: string;
  checked: readonly string[];
  isAncestor: (a: string, b: string) => boolean;
}): string {
  const within = o.checked.filter((c) => o.isAncestor(o.tag, c) && o.isAncestor(c, o.head));
  return within.find((c) => within.every((d) => o.isAncestor(d, c))) ?? o.tag;
}

/** [SYNC-14] ADR 254 decision 3: the person's word that the stored forms were checked, or null; given empty, refused. */
export function formsCheckedArg(argv: readonly string[]): string | null {
  const needs = `Say what you checked: ${DEPLOY_FLAGS.storedFormsChecked} "<what you checked>".`;
  const what = arg(DEPLOY_FLAGS.storedFormsChecked, argv, { needs })?.trim();
  if (what === undefined) return null;
  if (!what) throw new Error(needs);
  return what;
}

/**
 * [SYNC-14] ADR 254 decision 3: why the web app can't deploy against the mark's `tag` (null: no mark yet), or null.
 * With no mark, what the apps in people's hands read can't be judged, so the person's word is asked; a tag this clone
 * lacks can't be diffed against; else what the commits since may write (`storedFormsProblem`).
 */
export function webFormsProblem(o: {
  tag: string | null;
  inClone: boolean;
  newColumns: readonly string[];
  owners: readonly string[];
  checked: string | null;
  marks: string;
}): string | null {
  const retry = `deploy with ${DEPLOY_FLAGS.storedFormsChecked} "<what you checked>"`;
  if (o.tag === null)
    return o.checked === null
      ? `No native app version is marked yet (${o.marks}), so what the apps in people's hands read can't be judged: check that this commit writes nothing they can't read, then ${retry}.`
      : null;
  if (!o.inClone)
    return `${o.tag} isn't in this clone: git fetch --tags; if it isn't published yet, publish the Mac release first (ADR 254 decision 1).`;
  return storedFormsProblem({
    tag: o.tag,
    newColumns: o.newColumns,
    owners: o.owners,
    reason: o.checked ?? undefined,
    retry,
  });
}
