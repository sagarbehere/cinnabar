/**
 * The only place the display name is written. `tauri.conf.json` productName and
 * window titles read it at build time, so renaming the app is a one-line change.
 */
export const APP_DISPLAY_NAME = 'Cinnabar';

/**
 * [UI-117] ADR 235 decision 1: the app's version, by semantic versioning, one number for every platform; the native
 * apps' configs read it (`scripts/lib/tauri-config.ts`), a test holds `Cargo.toml`'s to it. Raised in a release
 * commit (where the first release and 1.0.0 stand: ADR 219 amendment 2): a minor step for a release with new features,
 * a patch step for one of fixes alone.
 */
export const APP_VERSION = '0.12.0';

/** [AGENT-42] ADR 253 decision 1: the agent's own version, released on its own (`release:agent`), apart from the app's. */
export const AGENT_VERSION = '0.1.0';

// Permanent identifiers, renamed once before sync started (ADR 029). Never rename them again.
export const BUNDLE_ID = 'com.codemastery.cinnabar';
export const STORAGE_NAME = 'cinnabar';
export const EXPORT_FORMAT = 'cinnabar-export';
// Named after the app by the owner's choice (ADR 027); permanent once the agent ships (Phase 8, ADR 199).
export const MCP_SERVER_NAME = 'cinnabar';
export const AGENT_SYSTEM_USER = 'cinnabar-agent';
/**
 * [AGENT-31] The agent's command, as the person types it on its machine: the same text as the service's user above, a
 * different thing. Every sentence that shows a command builds it from this (`agentCommand`, `apps/agent`).
 */
export const AGENT_COMMAND = 'cinnabar-agent';
/**
 * [AGENT-43] The agent's name where the person sees it on the Mac: its folder and logs, its Keychain items, and the app
 * launchd starts the service from, which Login Items names (ADR 259).
 */
export const AGENT_DISPLAY_NAME = `${APP_DISPLAY_NAME} Agent`;
/** [AGENT-43] The Mac's launchd agent's label and its app's bundle id, which the plist names as its app (ADR 259). */
export const AGENT_BUNDLE_ID = `${BUNDLE_ID}.agent`;

/**
 * [DATA-09] [AGENT-06] ADR 250 decision 1: what an agent's label starts with, `agent:<its token's name>`; no device's name
 * may start with it, in any case. Lowercase: `labelProblem` compares it with a case-folded name.
 */
export const AGENT_LABEL_PREFIX = 'agent:';
/** [DATA-09] The label every repair signs with, the same on every device (ADR 087, N2); no device takes it (R-53). */
export const REPAIR_DEVICE = 'repair';

/**
 * [UI-82] The facts of a build, fixed when it was built (`scripts/lib/build-info.ts`, ADR 150, ADR 235): its commit (a git
 * checkout: the count of commits to it, the build number the iPhone's builds carry too, and its short hash), or the name
 * `CINNABAR_VERSION` gave it, or none (a source tree without git). Null on the development server.
 */
export type BuildFacts =
  | { kind: 'commit'; count: number; hash: string; modified: boolean }
  | { kind: 'named'; name: string }
  | { kind: 'unknown' };

/**
 * [UI-82] [UI-117] Which build this is, as Help → About and the diagnostics' header say it: "Version 0.1.0 · Build 2277
 * (4a56da2)", "· modified" after the hash for a build with uncommitted changes; a packager's name as it is.
 */
export function versionText(of: string, build: BuildFacts | null): string {
  if (build?.kind === 'named') return build.name;
  const version = `Version ${of}`;
  if (build === null) return `${version} · Development`;
  if (build.kind === 'unknown') return `${version} · unknown build`;
  return `${version} · Build ${build.count} (${build.hash}${build.modified ? ' · modified' : ''})`;
}

/**
 * [UI-117] ADR 235 decision 5 (amended 2026-11-26): the project's public links, in `project-links.json` at the
 * repository's root (read by `scripts/lib/build-info.ts` when the app is built), which a fork edits; null where the file
 * has none, and About leaves that row out.
 */
export interface ProjectLinks {
  /** An `https:` address. */
  source: string | null;
  /** An `https:` address. */
  website: string | null;
  /** An email address. */
  support: string | null;
}

/** [UI-117] A package the app ships, as *All open-source licences* lists it: its licence as it declares it (SPDX), and its copyright lines. */
export interface OpenSourceEntry {
  name: string;
  version: string;
  licence: string;
  copyright: readonly string[];
}

/**
 * [UI-117] ADR 235 decision 8: *All open-source licences*, made when the app is built (`scripts/lib/licences.ts`): each
 * distinct licence text once, with the packages that ship it; the packages that ship no licence file apart.
 */
export interface OpenSourceList {
  groups: readonly { text: string; packages: readonly OpenSourceEntry[] }[];
  unfiled: readonly OpenSourceEntry[];
}
