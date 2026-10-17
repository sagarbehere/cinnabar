import { describe, expect, it } from 'vitest';
import { APP_CSP, tauriConfig } from '../../scripts/lib/tauri-config';

describe('the Mac app’s configuration (ADR 093)', () => {
  it('[SYNC-18] [SYNC-19] the built app has a strict Content-Security-Policy; development has none', () => {
    const directives = new Map(APP_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives.get('default-src')).toEqual(["'self'"]);
    for (const none of ['object-src', 'base-uri', 'form-action', 'frame-ancestors']) expect(directives.get(none)).toEqual(["'none'"]);
    expect(APP_CSP).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
    // [SYNC-19] Exactly Tauri's IPC until Phase 4, when the build's relay host joins it by name, never a wider `wss:` (ADR 130).
    expect(directives.get('connect-src')).toEqual(["'self'", 'ipc:', 'http://ipc.localhost']);
    expect(tauriConfig().app.security).toEqual({ csp: APP_CSP, devCsp: null }); // the committed file is this config: `npm run gen:check`
  });
});
