/**
 * The only place the display name is written. `tauri.conf.json` productName and
 * window titles read it at build time, so renaming the app is a one-line change.
 */
export const APP_DISPLAY_NAME = 'Cinnabar';

// Permanent identifiers. Never rename these, and keep the display name out of them.
export const BUNDLE_ID = 'com.codemastery.todos';
export const STORAGE_NAME = 'todos';
export const EXPORT_FORMAT = 'codemastery-todos-export';
// Named after the app by the owner's choice (ADR 027); permanent once the agent ships (Phase 4).
export const MCP_SERVER_NAME = 'cinnabar';
export const AGENT_SYSTEM_USER = 'cinnabar-agent';
