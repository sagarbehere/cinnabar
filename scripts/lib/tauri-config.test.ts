import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_CSP, tauriConfig } from './tauri-config';

describe('the Mac app’s configuration (ADR 093)', () => {
  it('[SYNC-18] the built app has a strict Content-Security-Policy, and the committed config is the generated one', () => {
    const directives = new Map(APP_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives.get('default-src')).toEqual(["'self'"]);
    for (const none of ['object-src', 'base-uri', 'form-action', 'frame-ancestors']) expect(directives.get(none)).toEqual(["'none'"]);
    expect(APP_CSP).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
    expect(tauriConfig().app.security).toEqual({ csp: APP_CSP, devCsp: null });
    const committed = JSON.parse(readFileSync('apps/app/src-tauri/tauri.conf.json', 'utf8')) as ReturnType<typeof tauriConfig>;
    expect(committed.app.security.csp).toBe(APP_CSP);
  });
});
