import { describe, expect, it } from 'vitest';
import viteConfig from '../../apps/app/vite.config';
import {
  cspFor,
  fallbackProblem,
  headersFile,
  IMMUTABLE_PATHS,
  REVALIDATED_PATHS,
  webHeaders,
} from '../../scripts/lib/csp';

const directives = (csp: string) => new Map(csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

describe('the web build’s headers (ADR 147 decision 3)', () => {
  it('[SYNC-22] the web build’s policy is the native apps’ less Tauri’s IPC', () => {
    const native = directives(cspFor('native'));
    const web = directives(cspFor('web'));
    expect(web.get('connect-src')).toEqual(["'self'", 'wss:', 'ws://localhost:*', 'ws://127.0.0.1:*']);
    for (const [name, sources] of native) if (name !== 'connect-src') expect(web.get(name), name).toEqual(sources);
    expect([...web.keys()]).toEqual([...native.keys()]);
  });

  it('[SYNC-22] the development server’s policy adds only the inline styles it injects, and the IPC `tauri dev` uses', () => {
    const dev = directives(cspFor('dev'));
    const native = directives(cspFor('native'));
    expect(dev.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    for (const [name, sources] of native) if (name !== 'style-src') expect(dev.get(name), name).toEqual(sources);
    expect(cspFor('web')).not.toContain('unsafe-inline');
  });

  it('[SYNC-22] every path gets the headers; only the files named by their content are kept for good', () => {
    const headers = webHeaders();
    expect(headers['Content-Security-Policy']).toBe(cspFor('web'));
    expect(headers['Strict-Transport-Security']).toBe('max-age=31536000');
    expect(headers['Permissions-Policy']).toBe('camera=(self), microphone=(), geolocation=()'); // ADR 171: the scanner's camera, this origin only
    const file = headersFile();
    const [all = '', hashed] = file.split(`${IMMUTABLE_PATHS}\n`);
    expect(all.split('\n')[0]).toBe('/*');
    for (const [name, value] of Object.entries(headers)) expect(all).toContain(`  ${name}: ${value}\n`);
    const revalidated = REVALIDATED_PATHS.map((path) => `${path}\n  Cache-Control: no-cache\n`).join('');
    expect(hashed).toBe(`  Cache-Control: public, max-age=31536000, immutable\n${revalidated}`); // the page, the manifest, the worker: checked on every load
    expect(REVALIDATED_PATHS).toEqual(['/', '/index.html', '/task/*', '/manifest.webmanifest', '/sw.js']); // [SYNC-22]'s list; [UI-124] a task's address, served the page
    expect(webHeaders('dev')['Content-Security-Policy']).toBe(cspFor('dev'));
  });

  it('[UI-124] [SYNC-22] a build holding a 404.html is refused: Pages would serve it for a task’s address, not the app; the build fails on it', async () => {
    expect(fallbackProblem(['index.html', '_headers', 'sw.js'])).toBeNull();
    expect(fallbackProblem(['index.html', '404.html'])).toMatch(/404\.html/);
    const config = viteConfig({ command: 'build', mode: 'production' });
    const plugins = ('then' in config ? [] : (config.plugins ?? [])).flat() as { name?: string }[];
    expect(plugins.map((p) => p.name)).toContain('single-page-fallback');
  });

  it("[SYNC-18] [SYNC-22] the build never inlines a font as a `data:` URL, which `font-src 'self'` refuses", () => {
    const config = viteConfig({ command: 'build', mode: 'production' });
    const inline = 'then' in config ? undefined : config.build?.assetsInlineLimit;
    if (typeof inline !== 'function') throw new Error('assetsInlineLimit is not a function');
    for (const font of ['a.woff2', 'b.woff', 'c.ttf', 'd.otf'])
      expect(inline(font, Buffer.alloc(10)), font).toBe(false);
    expect(inline('icon.svg', Buffer.alloc(10))).toBeUndefined(); // other small files: Vite's default
    expect(directives(cspFor('web')).get('font-src')).toEqual(["'self'"]);
  });
});
