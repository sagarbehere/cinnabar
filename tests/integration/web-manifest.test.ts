import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { readThemes, token } from '../../packages/ui/src/logic/tokens';
import { favicon, macIcon, SQUARE_MARK_SCALE, squareIcon } from '../../scripts/lib/app-icon';
import {
  APPLE_TOUCH_ICON,
  FAVICON,
  headTags,
  WEB_ICONS,
  WEB_ICON_SIZES,
  webManifest,
} from '../../scripts/lib/web-manifest';
import { join } from 'node:path';
import { REPO_ROOT } from '../../scripts/lib/paths';

const tokens = readFileSync(join(REPO_ROOT, 'packages/ui/tokens.css'), 'utf8');
const { light, dark } = readThemes(tokens);

describe('the web app’s manifest (ADR 147 decision 7)', () => {
  it('[UI-39] names the app only by its display name, opens standalone at /, and takes its colours from the tokens', () => {
    const m = webManifest(tokens);
    expect([m.name, m.short_name, m.display, m.start_url, m.scope, m.id]).toEqual([
      APP_DISPLAY_NAME,
      APP_DISPLAY_NAME,
      'standalone',
      '/',
      '/',
      '/',
    ]);
    expect([m.background_color, m.theme_color]).toEqual([light.bg, light.bg]);
    expect(m.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
  });

  it('[UI-39] the page has a theme colour per colour scheme and the Apple touch icon; every icon is made and kept', () => {
    const tags = headTags(tokens);
    expect(tags).toContain(`media="(prefers-color-scheme: light)" content="${light.bg}"`);
    expect(tags).toContain(`media="(prefers-color-scheme: dark)" content="${dark.bg}"`);
    expect(tags).toContain(`<link rel="apple-touch-icon" href="/${APPLE_TOUCH_ICON}" />`);
    // `npm run icons` makes exactly the sizes the manifest and the page name, and they are committed.
    const named = [...WEB_ICONS.map((i) => i.src), APPLE_TOUCH_ICON];
    expect(named.map((src) => Number(/(\d+)x\1\.png$/.exec(src)?.[1])).sort((a, b) => a - b)).toEqual([
      ...WEB_ICON_SIZES,
    ]);
    for (const src of named) expect(existsSync(join(REPO_ROOT, `apps/app/public/${src}`)), src).toBe(true);
  });

  it('[UI-88] the page names no status-bar style: iOS 27 hazes the page’s top under D86’s solid one too (the iPhone check’s L1)', () => {
    expect(headTags(tokens)).not.toContain('apple-mobile-web-app-status-bar-style');
  });

  it('[UI-39] the page names a favicon, an SVG and its 32-pixel PNG, both kept', () => {
    const tags = headTags(tokens);
    expect(tags).toContain(`<link rel="icon" href="/${FAVICON.svg}" type="image/svg+xml" />`);
    expect(tags).toContain(`<link rel="icon" href="/${FAVICON.png}" sizes="32x32" type="image/png" />`);
    for (const src of [FAVICON.svg, FAVICON.png])
      expect(existsSync(join(REPO_ROOT, `apps/app/public/${src}`)), src).toBe(true);
  });

  it('[UI-39] the favicon is the mark alone, cropped to the circle, in the light theme’s red or the dark theme’s', () => {
    const svg = favicon(tokens);
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('viewBox="226 226 572 572"');
    expect(svg).toContain(`stroke="${light.red}"`);
    expect(svg).toContain(`@media (prefers-color-scheme: dark) { * { stroke: ${dark.red}; } }`);
    expect(
      [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]).every((c) => c === light.red || c === dark.red),
    ).toBe(true);
  });

  it('[UI-39] a token tokens.css doesn’t declare is refused, never written as undefined', () => {
    expect(() => token(light, 'no-such-token')).toThrow('tokens.css declares no --no-such-token');
  });

  it('[UI-39] the icon is drawn in the theme’s colours: cinnabar on paper, square for the web, the Mac’s rounded square', () => {
    for (const svg of [squareIcon(tokens), macIcon(tokens)]) {
      expect(svg).toContain(`fill="${light.bg}"`);
      expect(svg).toContain(`stroke="${light.red}"`);
      expect(
        [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]).every((c) => c === light.bg || c === light.red),
      ).toBe(true);
    }
    expect(squareIcon(tokens)).toContain('<rect width="1024" height="1024"');
    expect(macIcon(tokens)).toContain('rx="185"');
  });

  it('[UI-39] the square draws the mark as large against its tile as the Mac draws it against its rounded square', () => {
    const plate = Number(/<rect x="\d+" y="\d+" width="(\d+)"/.exec(macIcon(tokens))?.[1]);
    const scale = Number(/scale\(([\d.]+)\)/.exec(squareIcon(tokens))?.[1]);
    expect(scale).toBeCloseTo(SQUARE_MARK_SCALE, 4);
    // the circle's outer diameter (r 250, stroke 58) against each tile: the same share, about 68%
    const outer = 2 * (250 + 58 / 2);
    expect((outer * scale) / 1024).toBeCloseTo(outer / plate, 3);
  });
});
