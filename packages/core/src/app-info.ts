/**
 * The only place the display name is written. `tauri.conf.json` productName and
 * window titles read it at build time, so renaming the app is a one-line change.
 */
export const APP_DISPLAY_NAME = 'Cinnabar';

// Permanent identifiers, renamed once before sync started (ADR 029). Never rename them again.
export const BUNDLE_ID = 'com.codemastery.cinnabar';
export const STORAGE_NAME = 'cinnabar';
export const EXPORT_FORMAT = 'cinnabar-export';
// Named after the app by the owner's choice (ADR 027); permanent once the agent ships (Phase 6, ADR 136).
export const MCP_SERVER_NAME = 'cinnabar';
export const AGENT_SYSTEM_USER = 'cinnabar-agent';

/** The device label of the Hermes agent (Phase 6), reserved for it (Q31; R-53 adds the rest). */
export const AGENT_DEVICE = 'hermes';
/** [DATA-09] The label every repair signs with, the same on every device (ADR 087, N2); no device takes it (R-53). */
export const REPAIR_DEVICE = 'repair';

/**
 * [UI-82] The facts of a build, fixed when it was built (`scripts/lib/build-info.ts`, ADR 150): its commit (a git
 * checkout), or the name `CINNABAR_VERSION` gave it, or none (a source tree without git). Null on the development server.
 */
export type BuildFacts =
  | { kind: 'commit'; date: string; hash: string; modified: boolean }
  | { kind: 'named'; name: string }
  | { kind: 'unknown' };

/** [UI-82] Settings → General's *Version*: "2026-10-19 · 4a56da2", "· modified" after a build with uncommitted changes. */
export function versionText(build: BuildFacts | null): string {
  if (build === null) return 'development';
  if (build.kind === 'named') return build.name;
  if (build.kind === 'unknown') return 'unknown build';
  return [build.date, build.hash, ...(build.modified ? ['modified'] : [])].join(' · ');
}
