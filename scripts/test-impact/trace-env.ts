// ADR 078: set by the full run, read by `playwright.config.ts`, which then records a trace of every
// WebKit test. Its own module with no imports, so the config loads nothing else of the scripts.
export const WEBKIT_TRACE_ENV = 'E2E_WEBKIT_TRACE';
