/**
 * [SYNC-14] The web app's deploy to Cloudflare Pages (ADR 147 decision 1): what must hold before it, and the upload.
 * What is live is always a reviewed, pushed commit of `main`: nothing uncommitted, and a HEAD its upstream has.
 */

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

/** Why the web app can't be deployed from here, or null. */
export function deployProblem(s: DeployState): string | null {
  if (s.branch !== 'main') return `This is ${s.branch}: the web app is deployed from main only, as its production deployment.`;
  if (s.status.trim()) return 'There are uncommitted changes: commit and push them first, so what is live is a reviewed commit.';
  if (s.headPushed === null) return 'This branch has no upstream: push it first.';
  if (!s.headPushed) return 'HEAD isn’t pushed: push it first, so what is live is a reviewed commit.';
  return null;
}

/** The project name from `--project <name>`, which every deploy names (none is written in the repo). */
export function projectArg(argv: readonly string[]): string | null {
  const i = argv.indexOf('--project');
  const name = i >= 0 ? argv[i + 1] : undefined;
  return name && !name.startsWith('-') ? name : null;
}

/** Wrangler's arguments: a production deployment of branch `main`, named by the commit. */
export function wranglerArgs(o: { project: string; dir: string; commit: string; message: string }): string[] {
  return ['--yes', WRANGLER, 'pages', 'deploy', o.dir, '--project-name', o.project, '--branch', 'main', '--commit-hash', o.commit, '--commit-message', o.message, '--commit-dirty=false'];
}
