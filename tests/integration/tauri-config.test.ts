import { describe, expect, it } from 'vitest';
import { APP_CSP, tauriConfig } from '../../scripts/lib/tauri-config';

describe('the Mac app’s configuration (ADR 093)', () => {
  it('[SYNC-18] [SYNC-19] the built app has a strict Content-Security-Policy; Tauri adds none in development, whose server sends its own', () => {
    const directives = new Map(APP_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives.get('default-src')).toEqual(["'self'"]);
    for (const none of ['object-src', 'base-uri', 'form-action', 'frame-ancestors']) expect(directives.get(none)).toEqual(["'none'"]);
    // A `*` only as the port of a relay on this machine: no host is a wildcard.
    expect(APP_CSP.replace(/ws:\/\/(localhost|127\.0\.0\.1):\*/g, '')).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
    // [SYNC-19] Tauri's IPC, and the person's relay: any host over `wss:`, or this machine over `ws:` (ADR 137 decision 9).
    expect(directives.get('connect-src')).toEqual(["'self'", 'ipc:', 'http://ipc.localhost', 'wss:', 'ws://localhost:*', 'ws://127.0.0.1:*']);
    expect(tauriConfig().app.security).toEqual({ csp: APP_CSP, devCsp: null }); // the committed file is this config: `npm run gen:check`
  });
});
