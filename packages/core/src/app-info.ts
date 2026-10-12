/**
 * The only place the display name is written. `tauri.conf.json` productName and
 * window titles read it at build time, so renaming the app is a one-line change.
 */
export const APP_DISPLAY_NAME = 'Cinnabar';

// Permanent identifiers, renamed once before sync started (ADR 029). Never rename them again.
export const BUNDLE_ID = 'com.codemastery.cinnabar';
export const STORAGE_NAME = 'cinnabar';
export const EXPORT_FORMAT = 'cinnabar-export';
/** [EXP-01] Earlier export format names that import still accepts. */
export const LEGACY_EXPORT_FORMATS: readonly string[] = ['codemastery-todos-export'];
// Named after the app by the owner's choice (ADR 027); permanent once the agent ships (Phase 4).
export const MCP_SERVER_NAME = 'cinnabar';
export const AGENT_SYSTEM_USER = 'cinnabar-agent';

/** The device label of the Hermes agent (Phase 4), reserved for it (Q31; R-53 adds the rest). */
export const AGENT_DEVICE = 'hermes';
/** [DATA-09] The label every repair signs with, the same on every device (ADR 087, N2); no device takes it (R-53). */
export const REPAIR_DEVICE = 'repair';
