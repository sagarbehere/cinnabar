// The Content-Security-Policy of every build, from one list of directives (ADR 093, ADR 137 decision 9,
// ADR 147 decision 3), and the web build's other headers. The native apps' config (the Mac's, iOS's) takes its policy from here
// (`tauri-config.ts`); the web build's `_headers` and Vite's servers too (`apps/app/vite.config.ts`).
import { THIS_MACHINE_HOSTS } from '../../packages/core/src/relay-hosts';
import { TASK_PATHS } from '../../packages/core/src/task-address';

/** Where the app runs: a native app (the Mac's, iOS's), the web build, or Vite's development server (the end-to-end tests). */
export type CspTarget = 'native' | 'web' | 'dev';

/**
 * The fonts are bundled, SQLite runs as WebAssembly in a same-origin worker, and nothing is loaded from
 * anywhere else. It connects to the person's relay, which may be any host ([SYNC-19], ADR 137 decision 9):
 * `wss:`, or `ws:` to this machine. A native app (the Mac's, iOS's) also reaches Tauri's commands over `ipc:`, as does `tauri dev`,
 * which loads the development server; that server injects each component's styles inline, which only it allows.
 */
export function cspFor(target: CspTarget): string {
  const ipc = target !== 'web' ? ['ipc:', 'http://ipc.localhost'] : [];
  const inlineStyles = target === 'dev' ? ["'unsafe-inline'"] : [];
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    ['style-src', "'self'", ...inlineStyles].join(' '),
    "font-src 'self'",
    "img-src 'self' data:",
    "worker-src 'self'",
    ['connect-src', "'self'", ...ipc, 'wss:', ...THIS_MACHINE_HOSTS.map((host) => `ws://${host}:*`)].join(' '),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** [SYNC-22] Every response's headers on the web build's host (and on Vite's preview server). */
export function webHeaders(target: 'web' | 'dev' = 'web'): Record<string, string> {
  return {
    'Content-Security-Policy': cspFor(target),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()', // ADR 171: Join's scanner, for the app's own origin only
    'Strict-Transport-Security': 'max-age=31536000', // not includeSubDomains: that would bind the whole domain
  };
}

/** [SYNC-22] Vite names the files under `assets/` by their content, so they never change and may be kept for good. */
export const IMMUTABLE_PATHS = '/assets/*';

/** [SYNC-22] [UI-39] The service worker's script: checked again on every load, whatever a host caches scripts for. */
export const SERVICE_WORKER_PATH = '/sw.js';

/** [SYNC-22] [UI-39] The web app's manifest, by the name the build gives it. */
export const MANIFEST_PATH = '/manifest.webmanifest';

/**
 * [SYNC-22] The files checked again on every load: the page (by its paths, a task's address among them: [UI-124], served
 * the page by a host that serves `index.html` for a path it has no file for), the manifest and the service worker.
 */
export const REVALIDATED_PATHS = ['/', '/index.html', TASK_PATHS, MANIFEST_PATH, SERVICE_WORKER_PATH] as const;

/**
 * [UI-124] Why a web build can't be served as the app's page for a task's address, or null: Cloudflare Pages serves
 * `index.html` for a path it has no file for only while the build holds no `404.html` (its single-page fallback).
 */
export const fallbackProblem = (files: readonly string[]): string | null =>
  files.includes('404.html')
    ? 'The web build holds a 404.html: the host would serve it for a task’s address (/task/<id>), not the app.'
    : null;

/**
 * [SYNC-22] Cloudflare Pages' `_headers` file: every path gets the headers; the hashed files are cached for good; the
 * page, the manifest and the service worker are never kept (a zone's browser-cache setting gave the worker 4 hours,
 * 2026-10-19, and can apply to any of them).
 */
export function headersFile(): string {
  const all = Object.entries(webHeaders()).map(([name, value]) => `  ${name}: ${value}`);
  const revalidated = REVALIDATED_PATHS.flatMap((path) => [path, '  Cache-Control: no-cache']);
  return [
    '/*',
    ...all,
    IMMUTABLE_PATHS,
    '  Cache-Control: public, max-age=31536000, immutable',
    ...revalidated,
    '',
  ].join('\n');
}
