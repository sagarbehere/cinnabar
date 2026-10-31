// [UI-39] The web app's manifest and the page's theme colours (ADR 147 decision 7): the name only from
// APP_DISPLAY_NAME, the colours only from the theme's tokens. `apps/app/vite.config.ts` hands them to
// vite-plugin-pwa and the page.
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { readThemes, token } from '../../packages/ui/src/logic/tokens';

/** The web app's icons, made by `npm run icons` from `apps/app/icon/app-icon-square.svg`, in `apps/app/public/`. */
export const WEB_ICONS = [
  { src: 'icons/192x192.png', sizes: '192x192', type: 'image/png' },
  { src: 'icons/512x512.png', sizes: '512x512', type: 'image/png' },
] as const;
/** The iPhone's home-screen icon, which Safari reads from the page, not the manifest. */
export const APPLE_TOUCH_ICON = 'icons/180x180.png';
/** The sizes `npm run icons` makes: the manifest's and the Apple touch icon's. */
export const WEB_ICON_SIZES = [180, 192, 512] as const;
/** The browser tab's icon: the SVG `npm run gen` writes, and the PNG `npm run icons` makes from it for browsers without SVG favicons. */
const FAVICON_PNG_SIZE = 32;
export const FAVICON = { svg: 'icons/favicon.svg', pngSize: FAVICON_PNG_SIZE, png: `icons/${FAVICON_PNG_SIZE}x${FAVICON_PNG_SIZE}.png` } as const;

export function webManifest(tokensCss: string) {
  const { light } = readThemes(tokensCss);
  return {
    id: '/',
    name: APP_DISPLAY_NAME,
    short_name: APP_DISPLAY_NAME,
    display: 'standalone' as const,
    start_url: '/',
    scope: '/',
    background_color: token(light, 'bg'),
    theme_color: token(light, 'bg'),
    icons: WEB_ICONS.map((icon) => ({ ...icon })),
  };
}

/**
 * The page's theme colour per colour scheme (the browser's bar and the iPhone's status bar), its favicon and its Apple touch
 * icon. [UI-88] D86: the installed app's status bar is solid (`default`, the theme colour), the page below it; under a
 * see-through one iOS 26 hazes the page's top, the bar's controls with it. iOS reads it when the app is added to the Home Screen.
 */
export function headTags(tokensCss: string): string {
  const { light, dark } = readThemes(tokensCss);
  return [
    `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${token(light, 'bg')}" />`,
    `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${token(dark, 'bg')}" />`,
    `<link rel="icon" href="/${FAVICON.png}" sizes="${FAVICON.pngSize}x${FAVICON.pngSize}" type="image/png" />`,
    `<link rel="icon" href="/${FAVICON.svg}" type="image/svg+xml" />`,
    `<link rel="apple-touch-icon" href="/${APPLE_TOUCH_ICON}" />`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`,
  ].join('\n    ');
}
